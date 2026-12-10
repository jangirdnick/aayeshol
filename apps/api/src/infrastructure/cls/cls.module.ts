import { Module, Global } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';

/**
 * AppClsModule
 *
 * Configures Continuation-Local Storage (AsyncLocalStorage) globally for NestJS.
 * Automatically wraps every incoming HTTP request with an isolated in-memory RAM context,
 * generating unique request IDs and providing zero-latency data sharing across services
 * without network calls.
 */
@Global()
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: { headers: Record<string, string | string[] | undefined> }) => {
          const reqId = req.headers['x-request-id'];
          if (typeof reqId === 'string' && reqId.trim().length > 0) {
            return reqId;
          }
          return crypto.randomUUID();
        },
      },
    }),
  ],
  exports: [ClsModule],
})
export class AppClsModule {}
