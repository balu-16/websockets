import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class PresenceService {
  constructor(private readonly supabaseService: SupabaseService) { }

  async updatePresence(userId: string, isOnline: boolean, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { error } = await supabase
      .from('profiles')
      .update({
        is_online: isOnline,
        last_seen: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.error('Failed to update presence:', error);
    }

    return { success: !error };
  }

  async getOnlineUsers(userIds: string[], accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { data, error } = await supabase
      .from('profiles')
      .select('id, is_online, last_seen')
      .in('id', userIds);

    if (error) {
      return [];
    }

    return data || [];
  }

  async setTypingIndicator(conversationId: string, userId: string, isTyping: boolean, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const { error } = await supabase
      .from('typing_indicators')
      .upsert({
        conversation_id: conversationId,
        user_id: userId,
        is_typing: isTyping,
        updated_at: new Date().toISOString(),
      });

    if (error) {
      console.error('Failed to update typing indicator:', error);
    }

    return { success: !error };
  }

  async getTypingUsers(conversationId: string, accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);

    const fiveSecondsAgo = new Date(Date.now() - 5000).toISOString();

    const { data, error } = await supabase
      .from('typing_indicators')
      .select(`
        user_id,
        profiles:user_id (id, phone, display_name)
      `)
      .eq('conversation_id', conversationId)
      .eq('is_typing', true)
      .gt('updated_at', fiveSecondsAgo);

    if (error) {
      return [];
    }

    return data || [];
  }
}
