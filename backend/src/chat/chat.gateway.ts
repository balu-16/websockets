import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { ChatService } from './chat.service';
import {
  AuthenticatedSocket,
  WS_CLOSE_CODES,
  WSServerEvent,
  WSClientEvent,
  WSNewMessageEvent,
  WSSendMessagePayload,
  WSMarkReadPayload,
  WSTypingPayload,
} from '../types/websocket.types';

@WebSocketGateway({ path: '/ws' })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  // In-memory connection tracking: userId -> Set of connected sockets
  private connections: Map<string, Set<AuthenticatedSocket>> = new Map();

  // Track recently delivered message IDs to prevent duplicates (per user)
  private recentlyDelivered: Map<string, Set<string>> = new Map();

  // Heartbeat interval for connection health check
  private heartbeatInterval: NodeJS.Timeout;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly chatService: ChatService,
  ) {}

  afterInit() {
    this.logger.log('WebSocket Gateway initialized');

    // Setup heartbeat to detect stale connections
    this.heartbeatInterval = setInterval(() => {
      this.connections.forEach((sockets, userId) => {
        sockets.forEach((socket) => {
          if (socket.isAlive === false) {
            this.logger.debug(`Terminating stale connection for user ${userId}`);
            socket.terminate();
            return;
          }
          socket.isAlive = false;
          socket.ping();
        });
      });
    }, 30000); // Check every 30 seconds
  }

  /**
   * Handle new WebSocket connection
   * JWT must be provided in query string: ws://host/ws?token=JWT
   */
  async handleConnection(client: AuthenticatedSocket, req: IncomingMessage) {
    this.logger.debug('New WebSocket connection attempt');

    try {
      // Extract token from query string
      const url = new URL(req.url || '', 'http://localhost');
      const token = url.searchParams.get('token');

      if (!token) {
        this.logger.warn('Connection rejected: Missing token');
        this.sendToClient(client, {
          type: 'auth_error',
          payload: { message: 'Missing authentication token' },
        });
        client.close(WS_CLOSE_CODES.MISSING_TOKEN, 'Missing token');
        return;
      }

      // Validate JWT using Supabase
      const user = await this.supabaseService.validateToken(token);
      if (!user) {
        this.logger.warn('Connection rejected: Invalid token');
        this.sendToClient(client, {
          type: 'auth_error',
          payload: { message: 'Invalid or expired token' },
        });
        client.close(WS_CLOSE_CODES.INVALID_TOKEN, 'Invalid token');
        return;
      }

      // Store authentication info on socket
      client.userId = user.id;
      client.accessToken = token;
      client.isAlive = true;

      // Setup pong handler for heartbeat
      client.on('pong', () => {
        client.isAlive = true;
      });

      // Log close events with reason
      client.on('close', (code, reason) => {
        this.logger.debug(`Socket close event: code=${code}, reason=${reason?.toString() || 'none'}`);
      });

      // Log errors
      client.on('error', (error) => {
        this.logger.error(`Socket error: ${error.message}`);
      });

      // Add to connection map
      this.addConnection(user.id, client);

      // Update user presence
      await this.updateUserPresence(user.id, true, token);

      // Send authentication success
      this.sendToClient(client, {
        type: 'authenticated',
        payload: {
          userId: user.id,
          message: 'Connected successfully',
        },
      });

      this.logger.log(`User ${user.id} connected (${this.getConnectionCount(user.id)} connections)`);

      // Deliver pending messages
      await this.deliverPendingMessages(client);

      // Setup message handler
      this.setupMessageHandler(client);

      // Notify other users that this user is online
      await this.broadcastPresenceChange(user.id, true);

    } catch (error) {
      this.logger.error(`Connection error: ${error.message}`);
      client.close(WS_CLOSE_CODES.INVALID_TOKEN, 'Authentication failed');
    }
  }

  /**
   * Handle WebSocket disconnection
   */
  async handleDisconnect(client: AuthenticatedSocket) {
    if (!client.userId) {
      return;
    }

    const userId = client.userId;
    this.removeConnection(userId, client);

    const remainingConnections = this.getConnectionCount(userId);
    this.logger.log(`User ${userId} disconnected (${remainingConnections} connections remaining)`);

    // Only update presence if no more connections
    if (remainingConnections === 0) {
      await this.updateUserPresence(userId, false, client.accessToken);
      await this.broadcastPresenceChange(userId, false);
    }
  }

  /**
   * Setup message handler for incoming WebSocket messages
   */
  private setupMessageHandler(client: AuthenticatedSocket) {
    client.on('message', async (data: Buffer) => {
      try {
        const message = JSON.parse(data.toString()) as WSClientEvent;
        await this.handleClientMessage(client, message);
      } catch (error) {
        this.logger.error(`Failed to process message: ${error.message}`);
        this.sendToClient(client, {
          type: 'error',
          payload: { code: 'INVALID_MESSAGE', message: 'Invalid message format' },
        });
      }
    });
  }

  /**
   * Route client messages to appropriate handlers
   */
  private async handleClientMessage(client: AuthenticatedSocket, message: WSClientEvent) {
    if (!client.userId || !client.accessToken) {
      this.sendToClient(client, {
        type: 'error',
        payload: { code: 'UNAUTHORIZED', message: 'Not authenticated' },
      });
      return;
    }

    switch (message.type) {
      case 'send_message':
        await this.handleSendMessage(client, message as WSSendMessagePayload);
        break;
      case 'mark_read':
        await this.handleMarkRead(client, message as WSMarkReadPayload);
        break;
      case 'typing':
        await this.handleTyping(client, message as WSTypingPayload);
        break;
      default:
        this.logger.warn(`Unknown message type: ${(message as any).type}`);
    }
  }

  /**
   * Handle send_message event
   * 
   * Message Flow:
   * 1. Validate sender
   * 2. Insert message to DB (status='sent')
   * 3. Send acknowledgment to sender
   * 4. Attempt delivery to recipients
   * 5. Update status to 'delivered' for online recipients
   */
  private async handleSendMessage(client: AuthenticatedSocket, message: WSSendMessagePayload) {
    const { conversation_id, content, message_type, client_message_id } = message.payload;

    try {
      // Insert message to database (source of truth)
      const savedMessage = await this.chatService.sendMessage(
        client.userId!,
        {
          conversationId: conversation_id,
          content,
          messageType: message_type || 'text',
          clientMessageId: client_message_id,
        },
        client.accessToken!,
      );

      // Send acknowledgment to sender
      this.sendToClient(client, {
        type: 'message_sent_ack',
        payload: {
          client_message_id,
          message_id: savedMessage.id,
          conversation_id: savedMessage.conversation_id,
          status: savedMessage.status,
          created_at: savedMessage.created_at,
        },
      });

      // Get conversation participants
      const participants = await this.chatService.getConversationParticipants(
        conversation_id,
        client.accessToken!,
      );

      // Prepare message event for recipients
      const messageEvent: WSNewMessageEvent = {
        type: 'new_message',
        payload: {
          id: savedMessage.id,
          conversation_id: savedMessage.conversation_id,
          sender_id: savedMessage.sender_id,
          content: savedMessage.content,
          message_type: savedMessage.message_type,
          status: savedMessage.status,
          created_at: savedMessage.created_at,
          client_message_id: savedMessage.client_message_id,
          sender: savedMessage.sender,
        },
      };

      // Deliver to all participants (including sender for multi-tab sync)
      const deliveredTo: string[] = [];

      for (const participantId of participants) {
        if (this.isUserOnline(participantId)) {
          // Send to all connections of this participant
          this.broadcastToUser(participantId, messageEvent);
          
          // Track delivery for non-sender recipients
          if (participantId !== client.userId) {
            deliveredTo.push(participantId);
          }
        }
      }

      // Update message status to 'delivered' if any recipient received it
      if (deliveredTo.length > 0) {
        await this.chatService.markMessageAsDelivered(savedMessage.id, client.accessToken!);

        // Notify sender of delivery
        this.broadcastToUser(client.userId!, {
          type: 'message_delivered',
          payload: {
            message_id: savedMessage.id,
            conversation_id: savedMessage.conversation_id,
            delivered_at: new Date().toISOString(),
          },
        });
      }

      this.logger.debug(`Message ${savedMessage.id} sent to ${deliveredTo.length} recipients`);

    } catch (error) {
      this.logger.error(`Failed to send message: ${error.message}`);
      this.sendToClient(client, {
        type: 'error',
        payload: {
          code: 'SEND_FAILED',
          message: error.message || 'Failed to send message',
        },
      });
    }
  }

  /**
   * Handle mark_read event
   * 
   * Flow:
   * 1. Update message statuses in DB
   * 2. Notify senders that their messages were read
   */
  private async handleMarkRead(client: AuthenticatedSocket, message: WSMarkReadPayload) {
    const { conversation_id, message_ids } = message.payload;

    try {
      const { updatedIds, senderIds } = await this.chatService.markAsRead(
        conversation_id,
        message_ids,
        client.userId!,
        client.accessToken!,
      );

      if (updatedIds.length > 0) {
        const readAt = new Date().toISOString();

        // Notify each sender that their messages were read
        for (const senderId of senderIds) {
          if (this.isUserOnline(senderId)) {
            this.broadcastToUser(senderId, {
              type: 'messages_read',
              payload: {
                conversation_id,
                message_ids: updatedIds,
                read_at: readAt,
                read_by: client.userId!,
              },
            });
          }
        }

        this.logger.debug(`${updatedIds.length} messages marked as read by ${client.userId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to mark messages as read: ${error.message}`);
    }
  }

  /**
   * Handle typing indicator
   */
  private async handleTyping(client: AuthenticatedSocket, message: WSTypingPayload) {
    const { conversation_id, is_typing } = message.payload;

    try {
      // Get conversation participants
      const participants = await this.chatService.getConversationParticipants(
        conversation_id,
        client.accessToken!,
      );

      // Broadcast typing indicator to other participants
      for (const participantId of participants) {
        if (participantId !== client.userId && this.isUserOnline(participantId)) {
          this.broadcastToUser(participantId, {
            type: 'typing',
            payload: {
              conversation_id,
              user_id: client.userId!,
              is_typing,
            },
          });
        }
      }
    } catch (error) {
      this.logger.error(`Failed to broadcast typing: ${error.message}`);
    }
  }

  /**
   * Deliver pending messages on reconnect
   */
  private async deliverPendingMessages(client: AuthenticatedSocket) {
    if (!client.userId || !client.accessToken) return;

    try {
      const pendingMessages = await this.chatService.getUndeliveredMessages(
        client.userId,
        client.accessToken,
      );

      if (pendingMessages.length === 0) return;

      // Initialize recently delivered set for this user if needed
      if (!this.recentlyDelivered.has(client.userId)) {
        this.recentlyDelivered.set(client.userId, new Set());
      }
      const delivered = this.recentlyDelivered.get(client.userId)!;

      // Filter out already delivered messages
      const newMessages = pendingMessages.filter(m => !delivered.has(m.id));

      if (newMessages.length === 0) return;

      // Send pending messages event
      this.sendToClient(client, {
        type: 'pending_messages',
        payload: {
          messages: newMessages.map(m => ({
            id: m.id,
            conversation_id: m.conversation_id,
            sender_id: m.sender_id,
            content: m.content,
            message_type: m.message_type,
            status: m.status,
            created_at: m.created_at,
            client_message_id: m.client_message_id,
            sender: m.sender,
          })),
        },
      });

      // Mark as delivered
      const messageIds = newMessages.map(m => m.id);
      await this.chatService.markAsDelivered(messageIds, client.accessToken);

      // Track as delivered (with TTL cleanup)
      messageIds.forEach(id => delivered.add(id));
      
      // Clean up old entries after 5 minutes
      setTimeout(() => {
        messageIds.forEach(id => delivered.delete(id));
      }, 5 * 60 * 1000);

      // Notify senders of delivery
      const senderGroups = new Map<string, string[]>();
      newMessages.forEach(m => {
        if (!senderGroups.has(m.sender_id)) {
          senderGroups.set(m.sender_id, []);
        }
        senderGroups.get(m.sender_id)!.push(m.id);
      });

      for (const [senderId, msgIds] of senderGroups) {
        if (this.isUserOnline(senderId)) {
          for (const msgId of msgIds) {
            const msg = newMessages.find(m => m.id === msgId)!;
            this.broadcastToUser(senderId, {
              type: 'message_delivered',
              payload: {
                message_id: msgId,
                conversation_id: msg.conversation_id,
                delivered_at: new Date().toISOString(),
              },
            });
          }
        }
      }

      this.logger.log(`Delivered ${newMessages.length} pending messages to user ${client.userId}`);

    } catch (error) {
      this.logger.error(`Failed to deliver pending messages: ${error.message}`);
    }
  }

  // ============================================
  // Connection Management
  // ============================================

  private addConnection(userId: string, socket: AuthenticatedSocket) {
    if (!this.connections.has(userId)) {
      this.connections.set(userId, new Set());
    }
    this.connections.get(userId)!.add(socket);
  }

  private removeConnection(userId: string, socket: AuthenticatedSocket) {
    const userSockets = this.connections.get(userId);
    if (userSockets) {
      userSockets.delete(socket);
      if (userSockets.size === 0) {
        this.connections.delete(userId);
        this.recentlyDelivered.delete(userId);
      }
    }
  }

  private getConnectionCount(userId: string): number {
    return this.connections.get(userId)?.size || 0;
  }

  isUserOnline(userId: string): boolean {
    return this.connections.has(userId) && this.connections.get(userId)!.size > 0;
  }

  // ============================================
  // Message Broadcasting
  // ============================================

  private sendToClient(client: WebSocket, event: WSServerEvent) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(event));
    }
  }

  broadcastToUser(userId: string, event: WSServerEvent) {
    const userSockets = this.connections.get(userId);
    if (userSockets) {
      userSockets.forEach(socket => this.sendToClient(socket, event));
    }
  }

  // ============================================
  // Presence Management
  // ============================================

  private async updateUserPresence(userId: string, isOnline: boolean, accessToken?: string) {
    try {
      const supabase = accessToken
        ? this.supabaseService.getClientWithAuth(accessToken)
        : this.supabaseService.getClient();

      await supabase
        .from('profiles')
        .update({
          is_online: isOnline,
          last_seen: new Date().toISOString(),
        })
        .eq('id', userId);
    } catch (error) {
      this.logger.error(`Failed to update presence for ${userId}: ${error.message}`);
    }
  }

  private async broadcastPresenceChange(userId: string, isOnline: boolean) {
    // Get all users who might care about this user's presence
    // For simplicity, we broadcast to all connected users
    // In production, you might want to limit this to friends/conversation participants
    
    const event: WSServerEvent = isOnline
      ? { type: 'user_online', payload: { user_id: userId } }
      : { type: 'user_offline', payload: { user_id: userId, last_seen: new Date().toISOString() } };

    this.connections.forEach((_, recipientId) => {
      if (recipientId !== userId) {
        this.broadcastToUser(recipientId, event);
      }
    });
  }

  // ============================================
  // Cleanup
  // ============================================

  onModuleDestroy() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    
    // Close all connections gracefully
    this.connections.forEach((sockets) => {
      sockets.forEach(socket => socket.close(1001, 'Server shutting down'));
    });
  }
}
