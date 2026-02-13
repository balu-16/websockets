import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

export interface SignupDto {
  phone: string;
  email?: string;
  password: string;
  displayName?: string;
}

export interface LoginDto {
  phone: string;
  password: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async signup(dto: SignupDto) {
    const supabase = this.supabaseService.getClient();
    
    const normalizedPhone = this.normalizePhone(dto.phone);
    if (!this.isValidPhone(normalizedPhone)) {
      throw new BadRequestException('Invalid phone number format');
    }

    const { data, error } = await supabase.auth.signUp({
      phone: normalizedPhone,
      password: dto.password,
      options: {
        data: {
          phone: normalizedPhone,
          display_name: dto.displayName || normalizedPhone,
          email: dto.email,
        },
      },
    });

    if (error) {
      throw new BadRequestException(error.message);
    }

    return {
      user: data.user,
      session: data.session,
      message: 'Signup successful',
    };
  }

  async login(dto: LoginDto) {
    const supabase = this.supabaseService.getClient();
    
    const normalizedPhone = this.normalizePhone(dto.phone);

    const { data, error } = await supabase.auth.signInWithPassword({
      phone: normalizedPhone,
      password: dto.password,
    });

    if (error) {
      throw new UnauthorizedException('Invalid phone number or password');
    }

    return {
      user: data.user,
      session: data.session,
      message: 'Login successful',
    };
  }

  async logout(accessToken: string) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    
    const { error } = await supabase.auth.signOut();
    
    if (error) {
      throw new BadRequestException(error.message);
    }

    return { message: 'Logged out successfully' };
  }

  async getProfile(userId: string) {
    const supabase = this.supabaseService.getClient();
    
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      throw new BadRequestException('Profile not found');
    }

    return data;
  }

  async updateProfile(userId: string, accessToken: string, updates: { display_name?: string; avatar_url?: string }) {
    const supabase = this.supabaseService.getClientWithAuth(accessToken);
    
    const { data, error } = await supabase
      .from('profiles')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      throw new BadRequestException(error.message);
    }

    return data;
  }

  private normalizePhone(phone: string): string {
    let cleaned = phone.replace(/\D/g, '');
    if (!cleaned.startsWith('+')) {
      if (cleaned.length === 10) {
        cleaned = '+1' + cleaned;
      } else if (!cleaned.startsWith('1') && cleaned.length === 11) {
        cleaned = '+' + cleaned;
      } else {
        cleaned = '+' + cleaned;
      }
    }
    return cleaned.startsWith('+') ? cleaned : '+' + cleaned;
  }

  private isValidPhone(phone: string): boolean {
    const phoneRegex = /^\+[1-9]\d{6,14}$/;
    return phoneRegex.test(phone);
  }
}
