import { Controller, Get, Post, Put, Delete, Body, Param, Query, Headers, UseGuards, Req } from '@nestjs/common';
import { ChatService, CreateMessageDto, CreateConversationDto } from './chat.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('chat')
@UseGuards(AuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('conversations')
  async getConversations(@Req() req: any, @Headers('authorization') auth: string) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.getConversations(req.user.id, token);
  }

  @Get('conversations/:id')
  async getConversation(
    @Param('id') id: string,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.getConversation(id, req.user.id, token);
  }

  @Post('conversations')
  async createConversation(
    @Body() dto: CreateConversationDto,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.createConversation(req.user.id, dto, token);
  }

  @Post('conversations/direct')
  async startDirectConversation(
    @Body() dto: { email: string },
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.startDirectConversation(req.user.id, dto.email, token);
  }

  @Get('conversations/:id/messages')
  async getMessages(
    @Param('id') id: string,
    @Query('limit') limit: string,
    @Query('before') before: string,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.getMessages(id, req.user.id, token, parseInt(limit) || 50, before);
  }

  @Post('messages')
  async sendMessage(
    @Body() dto: CreateMessageDto,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.sendMessage(req.user.id, dto, token);
  }

  @Put('messages/:id')
  async updateMessage(
    @Param('id') id: string,
    @Body() dto: { content: string },
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.updateMessage(id, req.user.id, dto.content, token);
  }

  @Delete('messages/:id')
  async deleteMessage(
    @Param('id') id: string,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.deleteMessage(id, req.user.id, token);
  }

  @Get('users/search')
  async searchUsers(
    @Query('q') query: string,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.searchUsers(query || '', req.user.id, token);
  }

  @Post('conversations/:id/read')
  async markRead(
    @Param('id') id: string,
    @Req() req: any,
    @Headers('authorization') auth: string,
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.chatService.markConversationRead(id, req.user.id, token);
  }
}
