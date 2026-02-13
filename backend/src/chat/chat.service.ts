import { Injectable, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { MessageStatus, DBMessage } from '../types/websocket.types';

export interface CreateMessageDto {
  conversationId: string;
  content: string;
  messageType?: string;
  clientMessageId?: string;
}

export interface CreateConversationDto {
  participantIds: string[];
  name?: string;
  isGroup?: boolean;
}

export interface MessageWithSender extends DBMessage {
  sender?: {
    id: string;
    email?: string;
    display_name?: string;
    avatar_url?: string;
  };
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  // ============================================
  // Conversation Methods
  // ============================================

  async getConversations(userId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data: participations, error: partError } = await supabase
      .from('conversation_participants')
      .select('conversation_id')
      .eq('user_id', userId);

    if (partError) throw new BadRequestException(partError.message);

    const conversationIds = participations?.map(p => p.conversation_id) || [];
    if (conversationIds.length === 0) return [];

    const { data: conversations, error } = await supabase
      .from('conversations')
      .select(`
        *,
        conversation_participants (
          user_id,
          profiles:user_id (id, email, display_name, avatar_url, is_online, last_seen)
        )
      `)
      .in('id', conversationIds)
      .order('updated_at', { ascending: false });

    if (error) throw new BadRequestException(error.message);

    const conversationsWithLastMessage = await Promise.all(
      (conversations || []).map(async (conv) => {
        const { data: lastMessage } = await supabase
          .from('messages')
          .select('*')
          .eq('conversation_id', conv.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        return { ...conv, last_message: lastMessage };
      })
    );

    return conversationsWithLastMessage;
  }

  async getConversation(conversationId: string, userId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const isParticipant = await this.isUserInConversation(conversationId, userId, accessToken);
    if (!isParticipant) {
      throw new ForbiddenException('Not a participant of this conversation');
    }

    const { data, error } = await supabase
      .from('conversations')
      .select(`
        *,
        conversation_participants (
          user_id,
          profiles:user_id (id, email, display_name, avatar_url, is_online, last_seen)
        )
      `)
      .eq('id', conversationId)
      .single();

    if (error) throw new BadRequestException(error.message);
    return data;
  }

  async createConversation(userId: string, dto: CreateConversationDto, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    if (!dto.isGroup && dto.participantIds.length === 1) {
      const otherUserId = dto.participantIds[0];
      const { data: existingConv } = await supabase
        .rpc('find_or_create_direct_conversation', { other_user_id: otherUserId });
      
      if (existingConv) {
        return this.getConversation(existingConv, userId, accessToken);
      }
    }

    const { data: conversation, error: convError } = await supabase
      .from('conversations')
      .insert({
        name: dto.name,
        is_group: dto.isGroup || false,
        created_by: userId,
      })
      .select()
      .single();

    if (convError) throw new BadRequestException(convError.message);

    const allParticipants = [...new Set([userId, ...dto.participantIds])];
    const participantRecords = allParticipants.map(uid => ({
      conversation_id: conversation.id,
      user_id: uid,
    }));

    const { error: partError } = await supabase
      .from('conversation_participants')
      .insert(participantRecords);

    if (partError) throw new BadRequestException(partError.message);

    return this.getConversation(conversation.id, userId, accessToken);
  }

  async getConversationParticipants(conversationId: string, accessToken: string): Promise<string[]> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('conversation_participants')
      .select('user_id')
      .eq('conversation_id', conversationId);

    if (error) {
      this.logger.error(`Failed to get conversation participants: ${error.message}`);
      return [];
    }

    return data?.map(p => p.user_id) || [];
  }

  // ============================================
  // Message Methods
  // ============================================

  async getMessages(conversationId: string, userId: string, accessToken: string, limit = 50, before?: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const isParticipant = await this.isUserInConversation(conversationId, userId, accessToken);
    if (!isParticipant) {
      throw new ForbiddenException('Not a participant of this conversation');
    }

    let query = supabase
      .from('messages')
      .select(`
        *,
        sender:sender_id (id, email, display_name, avatar_url)
      `)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (before) {
      query = query.lt('created_at', before);
    }

    const { data, error } = await query;

    if (error) throw new BadRequestException(error.message);
    return (data || []).reverse();
  }

  /**
   * Send a message with status tracking
   * 
   * Message lifecycle:
   * 1. Insert message with status='sent'
   * 2. Return message for WebSocket delivery attempt
   * 3. Gateway handles delivery status update
   */
  async sendMessage(
    userId: string, 
    dto: CreateMessageDto, 
    accessToken: string
  ): Promise<MessageWithSender> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    // Validate conversation membership
    const isParticipant = await this.isUserInConversation(dto.conversationId, userId, accessToken);
    if (!isParticipant) {
      throw new ForbiddenException('Not a participant of this conversation');
    }

    // Validate content
    if (!dto.content || dto.content.trim().length === 0) {
      throw new BadRequestException('Message content cannot be empty');
    }

    // Check for duplicate using client_message_id (idempotency)
    if (dto.clientMessageId) {
      const { data: existing } = await supabase
        .from('messages')
        .select('id')
        .eq('client_message_id', dto.clientMessageId)
        .single();

      if (existing) {
        this.logger.debug(`Duplicate message detected: ${dto.clientMessageId}`);
        // Return the existing message
        const { data: existingMessage } = await supabase
          .from('messages')
          .select(`
            *,
            sender:sender_id (id, email, display_name, avatar_url)
          `)
          .eq('id', existing.id)
          .single();
        return existingMessage as MessageWithSender;
      }
    }

    // Insert message with status='sent' (DB is source of truth)
    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: dto.conversationId,
        sender_id: userId,
        content: dto.content.trim(),
        message_type: dto.messageType || 'text',
        status: 'sent' as MessageStatus,
        client_message_id: dto.clientMessageId,
      })
      .select(`
        *,
        sender:sender_id (id, email, display_name, avatar_url)
      `)
      .single();

    if (error) {
      this.logger.error(`Failed to insert message: ${error.message}`);
      throw new BadRequestException(error.message);
    }

    // Update conversation's updated_at timestamp
    await supabase
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', dto.conversationId);

    this.logger.debug(`Message created: ${data.id} with status 'sent'`);
    return data as MessageWithSender;
  }

  /**
   * Get undelivered messages for a user (for reconnection)
   * Returns messages where the user is a recipient and status='sent'
   */
  async getUndeliveredMessages(userId: string, accessToken: string): Promise<MessageWithSender[]> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    // Get all conversations the user is in
    const { data: participations } = await supabase
      .from('conversation_participants')
      .select('conversation_id')
      .eq('user_id', userId);

    if (!participations || participations.length === 0) {
      return [];
    }

    const conversationIds = participations.map(p => p.conversation_id);

    // Get all messages with status='sent' in those conversations where user is NOT the sender
    const { data: messages, error } = await supabase
      .from('messages')
      .select(`
        *,
        sender:sender_id (id, email, display_name, avatar_url)
      `)
      .in('conversation_id', conversationIds)
      .neq('sender_id', userId)
      .eq('status', 'sent')
      .order('created_at', { ascending: true });

    if (error) {
      this.logger.error(`Failed to fetch undelivered messages: ${error.message}`);
      return [];
    }

    this.logger.debug(`Found ${messages?.length || 0} undelivered messages for user ${userId}`);
    return (messages || []) as MessageWithSender[];
  }

  /**
   * Mark messages as delivered
   * Called when recipient receives the message via WebSocket
   */
  async markAsDelivered(messageIds: string[], accessToken: string): Promise<void> {
    if (messageIds.length === 0) return;

    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    const now = new Date().toISOString();

    const { error } = await supabase
      .from('messages')
      .update({ 
        status: 'delivered' as MessageStatus,
        delivered_at: now,
      })
      .in('id', messageIds)
      .eq('status', 'sent'); // Only update if currently 'sent'

    if (error) {
      this.logger.error(`Failed to mark messages as delivered: ${error.message}`);
    } else {
      this.logger.debug(`Marked ${messageIds.length} messages as delivered`);
    }
  }

  /**
   * Mark a single message as delivered
   */
  async markMessageAsDelivered(messageId: string, accessToken: string): Promise<string | null> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from('messages')
      .update({ 
        status: 'delivered' as MessageStatus,
        delivered_at: now,
      })
      .eq('id', messageId)
      .eq('status', 'sent')
      .select('id')
      .single();

    if (error) {
      this.logger.error(`Failed to mark message as delivered: ${error.message}`);
      return null;
    }

    return data?.id || null;
  }

  /**
   * Mark messages as read
   * Called when recipient views the conversation
   */
  async markAsRead(
    conversationId: string, 
    messageIds: string[], 
    userId: string,
    accessToken: string
  ): Promise<{ updatedIds: string[]; senderIds: string[] }> {
    if (messageIds.length === 0) {
      return { updatedIds: [], senderIds: [] };
    }

    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    const now = new Date().toISOString();

    // Only mark messages where user is NOT the sender
    const { data: messages, error: fetchError } = await supabase
      .from('messages')
      .select('id, sender_id')
      .in('id', messageIds)
      .neq('sender_id', userId)
      .in('status', ['sent', 'delivered']);

    if (fetchError || !messages || messages.length === 0) {
      return { updatedIds: [], senderIds: [] };
    }

    const idsToUpdate = messages.map(m => m.id);
    const senderIds = [...new Set(messages.map(m => m.sender_id))];

    const { error } = await supabase
      .from('messages')
      .update({ 
        status: 'read' as MessageStatus,
        read_at: now,
      })
      .in('id', idsToUpdate);

    if (error) {
      this.logger.error(`Failed to mark messages as read: ${error.message}`);
      return { updatedIds: [], senderIds: [] };
    }

    // Update participant's last_read_at
    await supabase
      .from('conversation_participants')
      .update({ last_read_at: now })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);

    this.logger.debug(`Marked ${idsToUpdate.length} messages as read in conversation ${conversationId}`);
    return { updatedIds: idsToUpdate, senderIds };
  }

  /**
   * Get message by ID
   */
  async getMessage(messageId: string, accessToken: string): Promise<MessageWithSender | null> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('messages')
      .select(`
        *,
        sender:sender_id (id, email, display_name, avatar_url)
      `)
      .eq('id', messageId)
      .single();

    if (error) return null;
    return data as MessageWithSender;
  }

  // ============================================
  // Search Methods
  // ============================================

  async searchUsers(query: string, currentUserId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, display_name, avatar_url, is_online')
      .or(`email.ilike.%${query}%,display_name.ilike.%${query}%`)
      .neq('id', currentUserId)
      .limit(20);

    if (error) throw new BadRequestException(error.message);
    return data || [];
  }

  // ============================================
  // Helper Methods
  // ============================================

  async isUserInConversation(conversationId: string, userId: string, accessToken: string): Promise<boolean> {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('conversation_participants')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .single();

    return !error && !!data;
  }

  /**
   * Start a direct conversation with another user by email
   */
  async startDirectConversation(userId: string, otherUserEmail: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data: otherUser, error: userError } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', otherUserEmail)
      .single();

    if (userError || !otherUser) {
      throw new BadRequestException('User not found with this email');
    }

    const { data: convId, error: rpcError } = await supabase
      .rpc('find_or_create_direct_conversation', { other_user_id: otherUser.id });

    if (rpcError) throw new BadRequestException(rpcError.message);

    return this.getConversation(convId, userId, accessToken);
  }

  /**
   * Update a message (edit content)
   */
  async updateMessage(messageId: string, userId: string, content: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('messages')
      .update({
        content: content.trim(),
        is_edited: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .eq('sender_id', userId) // Only sender can edit
      .select()
      .single();

    if (error) throw new BadRequestException(error.message);
    return data;
  }

  /**
   * Delete a message
   */
  async deleteMessage(messageId: string, userId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', userId); // Only sender can delete

    if (error) throw new BadRequestException(error.message);
    return { message: 'Message deleted' };
  }

  /**
   * Mark entire conversation as read (REST API convenience method)
   */
  async markConversationRead(conversationId: string, userId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    const now = new Date().toISOString();

    // Get all unread messages in this conversation
    const { data: messages } = await supabase
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .neq('sender_id', userId)
      .in('status', ['sent', 'delivered']);

    if (messages && messages.length > 0) {
      const messageIds = messages.map(m => m.id);

      await supabase
        .from('messages')
        .update({
          status: 'read' as MessageStatus,
          read_at: now,
        })
        .in('id', messageIds);
    }

    // Update participant's last_read_at
    const { error } = await supabase
      .from('conversation_participants')
      .update({ last_read_at: now })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);

    if (error) throw new BadRequestException(error.message);
    return { success: true };
  }
}
