import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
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

  // Helmet security headers - applied early, before routes
  const isProduction = configService.get<string>('NODE_ENV') === 'production';
  app.use(
    helmet({
      // Content Security Policy - restrictive for API (JSON responses)
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          // API returns JSON, no scripts/styles needed from API itself
          // If frontend is served from same origin, adjust accordingly
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      // Prevent clickjacking
      frameguard: { action: 'deny' },
      // Prevent MIME type sniffing
      noSniff: true,
      // Referrer policy
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      // Cross-Origin policies
      crossOriginEmbedderPolicy: false, // Disable for API compatibility
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      // HSTS - only in production
      hsts: isProduction
        ? {
            maxAge: 31536000, // 1 year
            includeSubDomains: true,
            preload: true,
          }
        : false,
      // Hide X-Powered-By header
      hidePoweredBy: true,
      // X-DNS-Prefetch-Control
      dnsPrefetchControl: { allow: false },
      // Origin Agent Cluster
      originAgentCluster: true,
      // X-Permitted-Cross-Domain-Policies
      permittedCrossDomainPolicies: { permittedPolicies: 'none' },
      // X-XSS-Protection (legacy but still useful)
      xssFilter: true,
      // X-Download-Options (IE)
      ieNoOpen: true,
    }),
  );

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
