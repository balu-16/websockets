import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  private supabase: SupabaseClient;
  private serviceClient: SupabaseClient | null = null;

  constructor() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'Missing required environment variables: SUPABASE_URL and SUPABASE_ANON_KEY must be set'
      );
    }

    this.supabase = createClient(supabaseUrl, supabaseAnonKey);

    if (serviceRoleKey) {
      this.serviceClient = createClient(supabaseUrl, serviceRoleKey);
    }
  }

  onModuleInit() {
    if (!this.serviceClient) {
      this.logger.warn(
        'SUPABASE_SERVICE_ROLE_KEY is not set. Some privileged operations may not work correctly. ' +
        'See .env.example for required environment variables.'
      );
    }
  }

  getClient(): SupabaseClient {
    return this.supabase;
  }

  getServiceClient(): SupabaseClient {
    if (!this.serviceClient) {
      this.logger.warn('Service client not available, falling back to anon client');
    }
    return this.serviceClient || this.supabase;
  }

  getClientWithAuth(accessToken: string): SupabaseClient {
    const supabaseUrl = process.env.SUPABASE_URL!;
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;

    return createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    });
  }

  async validateToken(token: string): Promise<User | null> {
    const { data, error } = await this.supabase.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    return data.user;
  }
}
