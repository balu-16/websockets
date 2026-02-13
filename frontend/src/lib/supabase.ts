import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://wdfpzhlerwjlrndwhahi.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndkZnB6aGxlcndqbHJuZHdoYWhpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjkzMzcyMDUsImV4cCI6MjA4NDkxMzIwNX0.z8K7Doue2hvn3inpx__2oQBbt1wWyJ4i3qEAaBV8yF4';

console.log('[Supabase] Initializing client with:', {
  url: supabaseUrl,
  keyLength: supabaseAnonKey?.length,
  keyStart: supabaseAnonKey?.substring(0, 10),
  envUrl: import.meta.env.VITE_SUPABASE_URL,
});

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

// ============================================
// Type Definitions
// ============================================

export type MessageStatus = 'sent' | 'delivered' | 'read';

export type Profile = {
  id: string;
  email?: string;
  phone?: string;
  display_name?: string;
  avatar_url?: string;
  is_online: boolean;
  last_seen: string;
  created_at?: string;
  updated_at?: string;
};

export type Conversation = {
  id: string;
  name?: string;
  is_group: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  conversation_participants: {
    user_id: string;
    profiles: Profile;
  }[];
  last_message?: Message;
};

export type Message = {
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
  sender?: Profile;
};

export type FriendRequest = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  updated_at: string;
  sender?: Profile;
  receiver?: Profile;
};

export type Friend = {
  id: string;
  user_id: string;
  friend_id: string;
  created_at: string;
  friend?: Profile;
};
