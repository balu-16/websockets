import { Controller, Post, Get, Body, Param, Headers, UseGuards, Req } from '@nestjs/common';
import { PresenceService } from './presence.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('presence')
@UseGuards(AuthGuard)
export class PresenceController {
  constructor(private readonly presenceService: PresenceService) {}

  @Post('online')
  async setOnline(@Req() req: any, @Headers('authorization') auth: string) {
    const token = auth?.replace('Bearer ', '');
    return this.presenceService.updatePresence(req.user.id, true, token);
  }

  @Post('offline')
  async setOffline(@Req() req: any, @Headers('authorization') auth: string) {
    const token = auth?.replace('Bearer ', '');
    return this.presenceService.updatePresence(req.user.id, false, token);
  }

  @Post('typing')
  async setTyping(
    @Body() dto: { conversationId: string; isTyping: boolean },
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.presenceService.setTypingIndicator(dto.conversationId, req.user.id, dto.isTyping, token);
  }

  @Get('typing/:conversationId')
  async getTypingUsers(
    @Param('conversationId') conversationId: string,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.presenceService.getTypingUsers(conversationId, token);
  }
}
