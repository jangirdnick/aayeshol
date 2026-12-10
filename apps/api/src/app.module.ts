import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AppClsModule } from './infrastructure/cls/cls.module.js';
import { MailModule } from './infrastructure/mail/mail.module.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { SocialModule } from './social/social.module.js';
import { DriveModule } from './drive/drive.module.js';
import { AIContentModule } from './ai-content/ai-content.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'], // Follow standard environment variable resolution
    }),
    AppClsModule,
    MailModule,
    RedisModule,
    PrismaModule,
    AuthModule,
    SocialModule,
    DriveModule,
    AIContentModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
