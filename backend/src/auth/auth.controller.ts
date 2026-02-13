import { Controller, Post, Get, Put, Body, Headers, UseGuards, Req } from '@nestjs/common';
import { AuthService, SignupDto, LoginDto } from './auth.service';
import { AuthGuard } from './auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  async signup(@Body() dto: SignupDto) {
    return this.authService.signup(dto);
  }

  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  async logout(@Headers('authorization') auth: string) {
    const token = auth?.replace('Bearer ', '');
    return this.authService.logout(token);
  }

  @Get('profile')
  @UseGuards(AuthGuard)
  async getProfile(@Req() req: any) {
    return this.authService.getProfile(req.user.id);
  }

  @Put('profile')
  @UseGuards(AuthGuard)
  async updateProfile(
    @Req() req: any,
    @Headers('authorization') auth: string,
    @Body() updates: { display_name?: string; avatar_url?: string },
  ) {
    const token = auth?.replace('Bearer ', '');
    return this.authService.updateProfile(req.user.id, token, updates);
  }
}
