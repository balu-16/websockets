// WebSocket Message Types for Real-Time Chat

export type MessageStatus = 'sent' | 'delivered' | 'read';

// ============================================
// Server -> Client Events
// ============================================

export interface WSAuthenticatedEvent {
  type: 'authenticated';
  payload: {
    userId: string;
    message: string;
  };
}

export interface WSAuthErrorEvent {
  type: 'auth_error';
  payload: {
    message: string;
  };
}

export interface WSNewMessageEvent {
  type: 'new_message';
  payload: {
    id: string;
    conversation_id: string;
    sender_id: string;
    content: string;
    message_type: string;
    status: MessageStatus;
    created_at: string;
    client_message_id?: string;
    sender?: {
      id: string;
      email?: string;
      display_name?: string;
      avatar_url?: string;
    };
  };
}

export interface WSMessageDeliveredEvent {
  type: 'message_delivered';
  payload: {
    message_id: string;
    conversation_id: string;
    delivered_at: string;
  };
}

export interface WSMessageReadEvent {
  type: 'message_read';
  payload: {
    message_id: string;
    conversation_id: string;
    read_at: string;
    read_by: string;
  };
}

export interface WSMessagesReadEvent {
  type: 'messages_read';
  payload: {
    conversation_id: string;
    message_ids: string[];
    read_at: string;
    read_by: string;
  };
}

export interface WSPendingMessagesEvent {
  type: 'pending_messages';
  payload: {
    messages: WSNewMessageEvent['payload'][];
  };
}

export interface WSUserOnlineEvent {
  type: 'user_online';
  payload: {
    user_id: string;
  };
}

export interface WSUserOfflineEvent {
  type: 'user_offline';
  payload: {
    user_id: string;
    last_seen: string;
  };
}

export interface WSTypingEvent {
  type: 'typing';
  payload: {
    conversation_id: string;
    user_id: string;
    is_typing: boolean;
  };
}

export interface WSErrorEvent {
  type: 'error';
  payload: {
    code: string;
    message: string;
  };
}

export interface WSMessageSentAckEvent {
  type: 'message_sent_ack';
  payload: {
    client_message_id: string;
    message_id: string;
    conversation_id: string;
    status: MessageStatus;
    created_at: string;
  };
}

// Union type for all server events
export type WSServerEvent =
  | WSAuthenticatedEvent
  | WSAuthErrorEvent
  | WSNewMessageEvent
  | WSMessageDeliveredEvent
  | WSMessageReadEvent
  | WSMessagesReadEvent
  | WSPendingMessagesEvent
  | WSUserOnlineEvent
  | WSUserOfflineEvent
  | WSTypingEvent
  | WSErrorEvent
  | WSMessageSentAckEvent;

// ============================================
// Client -> Server Events
// ============================================

export interface WSSendMessagePayload {
  type: 'send_message';
  payload: {
    conversation_id: string;
    content: string;
    message_type?: string;
    client_message_id: string; // UUID generated client-side for deduplication
  };
}

export interface WSMarkReadPayload {
  type: 'mark_read';
  payload: {
    conversation_id: string;
    message_ids: string[];
  };
}

export interface WSTypingPayload {
  type: 'typing';
  payload: {
    conversation_id: string;
    is_typing: boolean;
  };
}

export interface WSJoinConversationPayload {
  type: 'join_conversation';
  payload: {
    conversation_id: string;
  };
}

export interface WSLeaveConversationPayload {
  type: 'leave_conversation';
  payload: {
    conversation_id: string;
  };
}

// Union type for all client events
export type WSClientEvent =
  | WSSendMessagePayload
  | WSMarkReadPayload
  | WSTypingPayload
  | WSJoinConversationPayload
  | WSLeaveConversationPayload;

// ============================================
// WebSocket Connection States
// ============================================

export type WSConnectionState = 
  | 'connecting'
  | 'connected'
  | 'authenticated'
  | 'disconnected'
  | 'reconnecting'
  | 'error';

// ============================================
// WebSocket Close Codes
// ============================================

export const WS_CLOSE_CODES = {
  MISSING_TOKEN: 4001,
  INVALID_TOKEN: 4002,
  TOKEN_EXPIRED: 4003,
  UNAUTHORIZED: 4004,
} as const;

// ============================================
// Helper Types
// ============================================

export interface PendingMessage {
  client_message_id: string;
  conversation_id: string;
  content: string;
  message_type: string;
  created_at: string;
  status: 'pending' | 'sending' | 'failed';
  retryCount: number;
}

export interface WSEventHandlers {
  onAuthenticated?: (event: WSAuthenticatedEvent) => void;
  onAuthError?: (event: WSAuthErrorEvent) => void;
  onNewMessage?: (event: WSNewMessageEvent) => void;
  onMessageDelivered?: (event: WSMessageDeliveredEvent) => void;
  onMessageRead?: (event: WSMessageReadEvent) => void;
  onMessagesRead?: (event: WSMessagesReadEvent) => void;
  onPendingMessages?: (event: WSPendingMessagesEvent) => void;
  onUserOnline?: (event: WSUserOnlineEvent) => void;
  onUserOffline?: (event: WSUserOfflineEvent) => void;
  onTyping?: (event: WSTypingEvent) => void;
  onError?: (event: WSErrorEvent) => void;
  onMessageSentAck?: (event: WSMessageSentAckEvent) => void;
  onConnectionStateChange?: (state: WSConnectionState) => void;
}
