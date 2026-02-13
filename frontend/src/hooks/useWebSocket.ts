import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  WSConnectionState,
  WSServerEvent,
  WSClientEvent,
  WS_CLOSE_CODES,
  WSEventHandlers,
  PendingMessage,
} from '../types/websocket';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:3001/ws';

// Reconnection configuration
const RECONNECT_BASE_DELAY = 1000; // 1 second
const RECONNECT_MAX_DELAY = 30000; // 30 seconds
const MAX_RECONNECT_ATTEMPTS = 10;

interface UseWebSocketOptions {
  onMessage?: (event: WSServerEvent) => void;
  handlers?: WSEventHandlers;
  autoConnect?: boolean;
}

interface UseWebSocketReturn {
  connectionState: WSConnectionState;
  isConnected: boolean;
  isAuthenticated: boolean;
  send: (event: WSClientEvent) => boolean;
  sendMessage: (conversationId: string, content: string, messageType?: string) => string | null;
  markAsRead: (conversationId: string, messageIds: string[]) => void;
  setTyping: (conversationId: string, isTyping: boolean) => void;
  connect: () => void;
  disconnect: () => void;
  pendingMessages: Map<string, PendingMessage>;
}

export function useWebSocket(options: UseWebSocketOptions = {}): UseWebSocketReturn {
  const { session, user } = useAuth();
  const { onMessage, handlers, autoConnect = true } = options;

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const handlersRef = useRef(handlers);
  const isConnectingRef = useRef(false);
  const intentionalDisconnectRef = useRef(false);

  const [connectionState, setConnectionState] = useState<WSConnectionState>('disconnected');
  const [pendingMessages] = useState<Map<string, PendingMessage>>(new Map());

  // Keep handlers ref updated
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  // Generate unique client message ID
  const generateClientMessageId = useCallback((): string => {
    return crypto.randomUUID();
  }, []);

  // Handle incoming WebSocket messages
  const handleMessage = useCallback((event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data) as WSServerEvent;
      
      console.log('[WebSocket] Received:', data.type);
      
      // Call generic message handler
      onMessage?.(data);

      // Call specific handlers
      const h = handlersRef.current;
      if (!h) return;

      switch (data.type) {
        case 'authenticated':
          setConnectionState('authenticated');
          reconnectAttemptRef.current = 0;
          h.onAuthenticated?.(data);
          break;
        case 'auth_error':
          setConnectionState('error');
          h.onAuthError?.(data);
          break;
        case 'new_message':
          h.onNewMessage?.(data);
          break;
        case 'message_delivered':
          h.onMessageDelivered?.(data);
          break;
        case 'message_read':
          h.onMessageRead?.(data);
          break;
        case 'messages_read':
          h.onMessagesRead?.(data);
          break;
        case 'pending_messages':
          h.onPendingMessages?.(data);
          break;
        case 'user_online':
          h.onUserOnline?.(data);
          break;
        case 'user_offline':
          h.onUserOffline?.(data);
          break;
        case 'typing':
          h.onTyping?.(data);
          break;
        case 'error':
          h.onError?.(data);
          break;
        case 'message_sent_ack':
          // Remove from pending messages
          if (data.payload.client_message_id) {
            pendingMessages.delete(data.payload.client_message_id);
          }
          h.onMessageSentAck?.(data);
          break;
      }
    } catch (error) {
      console.error('[WebSocket] Failed to parse message:', error);
    }
  }, [onMessage, pendingMessages]);

  // Calculate reconnect delay with exponential backoff
  const getReconnectDelay = useCallback((): number => {
    const delay = Math.min(
      RECONNECT_BASE_DELAY * Math.pow(2, reconnectAttemptRef.current),
      RECONNECT_MAX_DELAY
    );
    return delay + Math.random() * 1000; // Add jitter
  }, []);

  // Connect to WebSocket
  const connect = useCallback(() => {
    // Don't connect if no session
    if (!session?.access_token) {
      console.log('[WebSocket] No session token available');
      return;
    }

    // Don't create multiple connections
    if (isConnectingRef.current) {
      console.log('[WebSocket] Already connecting, skipping');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('[WebSocket] Already connected');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.CONNECTING) {
      console.log('[WebSocket] Connection in progress');
      return;
    }

    // Clear any pending reconnect
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    isConnectingRef.current = true;
    intentionalDisconnectRef.current = false;
    setConnectionState('connecting');

    try {
      // Connect with JWT in query string
      const url = `${WS_URL}?token=${encodeURIComponent(session.access_token)}`;
      console.log('[WebSocket] Connecting to:', WS_URL);
      
      const ws = new WebSocket(url);

      ws.onopen = () => {
        console.log('[WebSocket] Connection opened');
        isConnectingRef.current = false;
        setConnectionState('connected');
        handlersRef.current?.onConnectionStateChange?.('connected');
      };

      ws.onmessage = handleMessage;

      ws.onerror = (error) => {
        console.error('[WebSocket] Error:', error);
        isConnectingRef.current = false;
      };

      ws.onclose = (event) => {
        console.log(`[WebSocket] Closed: code=${event.code}, reason=${event.reason}, wasClean=${event.wasClean}`);
        isConnectingRef.current = false;
        wsRef.current = null;

        // Handle specific close codes
        if (event.code === WS_CLOSE_CODES.INVALID_TOKEN || 
            event.code === WS_CLOSE_CODES.TOKEN_EXPIRED) {
          setConnectionState('error');
          handlersRef.current?.onConnectionStateChange?.('error');
          // Don't reconnect - token is invalid
          return;
        }

        setConnectionState('disconnected');
        handlersRef.current?.onConnectionStateChange?.('disconnected');

        // Attempt reconnect if not intentionally disconnected
        if (!intentionalDisconnectRef.current && 
            event.code !== 1000 && 
            reconnectAttemptRef.current < MAX_RECONNECT_ATTEMPTS) {
          setConnectionState('reconnecting');
          handlersRef.current?.onConnectionStateChange?.('reconnecting');
          
          const delay = getReconnectDelay();
          reconnectAttemptRef.current++;
          
          console.log(`[WebSocket] Reconnecting in ${Math.round(delay)}ms (attempt ${reconnectAttemptRef.current}/${MAX_RECONNECT_ATTEMPTS})`);
          
          reconnectTimeoutRef.current = setTimeout(() => {
            connect();
          }, delay);
        }
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('[WebSocket] Failed to create connection:', error);
      isConnectingRef.current = false;
      setConnectionState('error');
    }
  }, [session?.access_token, handleMessage, getReconnectDelay]);

  // Disconnect from WebSocket
  const disconnect = useCallback(() => {
    console.log('[WebSocket] Disconnect called');
    
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    intentionalDisconnectRef.current = true;
    isConnectingRef.current = false;

    if (wsRef.current) {
      wsRef.current.close(1000, 'Client disconnecting');
      wsRef.current = null;
    }

    setConnectionState('disconnected');
  }, []);

  // Send a WebSocket event
  const send = useCallback((event: WSClientEvent): boolean => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) {
      console.warn('[WebSocket] Cannot send: not connected');
      return false;
    }

    try {
      wsRef.current.send(JSON.stringify(event));
      return true;
    } catch (error) {
      console.error('[WebSocket] Failed to send:', error);
      return false;
    }
  }, []);

  // Send a chat message
  const sendMessage = useCallback((
    conversationId: string,
    content: string,
    messageType: string = 'text'
  ): string | null => {
    const clientMessageId = generateClientMessageId();

    // Add to pending messages for tracking
    pendingMessages.set(clientMessageId, {
      client_message_id: clientMessageId,
      conversation_id: conversationId,
      content,
      message_type: messageType,
      created_at: new Date().toISOString(),
      status: 'sending',
      retryCount: 0,
    });

    const sent = send({
      type: 'send_message',
      payload: {
        conversation_id: conversationId,
        content,
        message_type: messageType,
        client_message_id: clientMessageId,
      },
    });

    if (!sent) {
      // Mark as failed if couldn't send
      const pending = pendingMessages.get(clientMessageId);
      if (pending) {
        pending.status = 'failed';
      }
      return null;
    }

    return clientMessageId;
  }, [send, generateClientMessageId, pendingMessages]);

  // Mark messages as read
  const markAsRead = useCallback((conversationId: string, messageIds: string[]) => {
    if (messageIds.length === 0) return;

    send({
      type: 'mark_read',
      payload: {
        conversation_id: conversationId,
        message_ids: messageIds,
      },
    });
  }, [send]);

  // Set typing indicator
  const setTyping = useCallback((conversationId: string, isTyping: boolean) => {
    send({
      type: 'typing',
      payload: {
        conversation_id: conversationId,
        is_typing: isTyping,
      },
    });
  }, [send]);

  // Auto-connect when session is available
  useEffect(() => {
    if (autoConnect && session?.access_token && user) {
      // Small delay to avoid race conditions with React StrictMode
      const timeout = setTimeout(() => {
        connect();
      }, 100);
      
      return () => clearTimeout(timeout);
    }
  }, [autoConnect, session?.access_token, user?.id, connect]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      // Don't close the WebSocket on unmount - it might be a StrictMode re-render
    };
  }, []);

  // Handle visibility change - reconnect when tab becomes visible
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && 
          session?.access_token && 
          !wsRef.current &&
          connectionState === 'disconnected' &&
          !intentionalDisconnectRef.current) {
        console.log('[WebSocket] Tab visible, reconnecting');
        reconnectAttemptRef.current = 0;
        connect();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [session?.access_token, connectionState, connect]);

  return {
    connectionState,
    isConnected: connectionState === 'connected' || connectionState === 'authenticated',
    isAuthenticated: connectionState === 'authenticated',
    send,
    sendMessage,
    markAsRead,
    setTyping,
    connect,
    disconnect,
    pendingMessages,
  };
}

export default useWebSocket;
