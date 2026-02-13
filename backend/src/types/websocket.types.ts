import { WebSocket } from 'ws';

// ============================================
// Message Status
// ============================================

export type MessageStatus = 'sent' | 'delivered' | 'read';

// ============================================
// Authenticated Socket Extension
// ============================================

export interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  accessToken?: string;
  isAlive?: boolean;
}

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
    client_message_id: string;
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
// WebSocket Close Codes
// ============================================

export const WS_CLOSE_CODES = {
  MISSING_TOKEN: 4001,
  INVALID_TOKEN: 4002,
  TOKEN_EXPIRED: 4003,
  UNAUTHORIZED: 4004,
} as const;

// ============================================
// Database Types
// ============================================

export interface DBMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  message_type: string;
  status: MessageStatus;
  is_edited: boolean;
  created_at: string;
  updated_at: string;
  delivered_at?: string;
  read_at?: string;
  client_message_id?: string;
  sender?: {
    id: string;
    email?: string;
    display_name?: string;
    avatar_url?: string;
  };
}

export interface DBConversationParticipant {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at?: string;
}
