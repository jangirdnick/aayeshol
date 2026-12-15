import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { MailModule } from './infrastructure/mail/mail.module.js';
import { AppClsModule } from './infrastructure/cls/cls.module.js';
import { SocialModule } from './social/social.module.js';
import { DriveModule } from './drive/drive.module.js';
import { DraftsModule } from './drafts/drafts.module.js';
import { PostsModule } from './posts/posts.module.js';
import { AIContentModule } from './ai-content/ai-content.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Production must actually load .env.production (previously only
      // .env/.env.local were read, so production OAuth callback URLs silently
      // fell back to whatever .env contained). Real process env vars still
      // win over files, which is how most hosts inject config.
      envFilePath:
        process.env.NODE_ENV === 'production'
          ? ['.env.production', '.env']
          : ['.env.local', '.env'],
    }),
    BullModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('REDIS_HOST') || 'localhost',
          port: Number(configService.get<number>('REDIS_PORT') || 6379),
          password: configService.get<string>('REDIS_PASSWORD') || undefined,
        },
      }),
      inject: [ConfigService],
    }),
    AppClsModule,
    MailModule,
    RedisModule,
    PrismaModule,
    AuthModule,
    SocialModule,
    DriveModule,
    DraftsModule,
    PostsModule,
    AIContentModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
