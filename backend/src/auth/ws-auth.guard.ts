import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { SupabaseService } from '../supabase/supabase.service';
import { AuthenticatedSocket, WS_CLOSE_CODES } from '../types/websocket.types';

/**
 * WebSocket Authentication Guard
 * 
 * Validates JWT tokens for WebSocket connections.
 * Used as a guard for WebSocket message handlers.
 * 
 * Note: Initial connection authentication is handled in the gateway's
 * handleConnection method, not through this guard.
 */
@Injectable()
export class WsAuthGuard implements CanActivate {
  private readonly logger = new Logger(WsAuthGuard.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client: AuthenticatedSocket = context.switchToWs().getClient();

    // Check if the socket has already been authenticated during connection
    if (!client.userId || !client.accessToken) {
      this.logger.warn('Unauthenticated WebSocket attempting to send message');
      throw new WsException({
        code: WS_CLOSE_CODES.UNAUTHORIZED,
        message: 'Not authenticated',
      });
    }

    // Optionally re-validate the token for each message (adds latency but ensures security)
    // Uncomment if you want per-message token validation:
    /*
    const user = await this.supabaseService.validateToken(client.accessToken);
    if (!user) {
      this.logger.warn(`Token validation failed for user ${client.userId}`);
      throw new WsException({
        code: WS_CLOSE_CODES.TOKEN_EXPIRED,
        message: 'Token expired or invalid',
      });
    }
    */

    return true;
  }
}

/**
 * Utility function to extract and validate token from WebSocket connection
 * Used in the gateway's handleConnection method
 */
export function extractTokenFromUrl(url: string): string | null {
  try {
    const parsedUrl = new URL(url, 'http://localhost');
    return parsedUrl.searchParams.get('token');
  } catch (error) {
    return null;
  }
}

/**
 * Utility function to validate a WebSocket connection
 * Returns the user if valid, null if invalid
 */
export async function validateWebSocketConnection(
  supabaseService: SupabaseService,
  token: string | null,
): Promise<{ userId: string; email?: string } | null> {
  if (!token) {
    return null;
  }

  try {
    const user = await supabaseService.validateToken(token);
    if (!user) {
      return null;
    }
    return {
      userId: user.id,
      email: user.email,
    };
  } catch (error) {
    return null;
  }
}
