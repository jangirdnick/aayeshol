import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

async function bootstrap() {
  const logLevels = (process.env.LOG_LEVEL ?? 'log,warn,error,debug')
    .split(',')
    .map((level) => level.trim())
    .filter((level): level is 'log' | 'error' | 'warn' | 'debug' | 'verbose' =>
      ['log', 'error', 'warn', 'debug', 'verbose'].includes(level),
    );
  const app = await NestFactory.create(AppModule, {
    logger: logLevels.length > 0 ? logLevels : ['log', 'warn', 'error'],
  });
  const configService = app.get(ConfigService);

  const frontendUrl = configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
  const allowedOrigins = frontendUrl.split(',').map((url) => url.trim());

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        Logger.warn(`CORS blocked request from origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  });

  app.use(cookieParser());
  app.setGlobalPrefix('api');

  // Standardize every error into the shared ApiErrorResponse envelope without leaking internals.
  app.useGlobalFilters(new HttpExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const port = configService.get<number>('API_PORT') || configService.get<number>('PORT') || 3001;
  await app.listen(port);

  Logger.log(`🚀 API is running on: ${allowedOrigins.map((url) => `${url}`)}`);
}
await bootstrap();
