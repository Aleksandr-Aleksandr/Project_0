import 'dotenv/config';
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

/**
 * Предохранитель процесса: агрегатор держит много внешних соединений
 * (IMAP, Discord WebSocket), и сетевые сбои в недрах библиотек могут
 * выбрасывать uncaught error. Логируем и продолжаем работать,
 * вместо того чтобы ронять весь сервис.
 */
process.on('uncaughtException', (err) => {
  console.error(`[uncaughtException] ${err.stack ?? err.message}`);
});
process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
  console.warn(`[unhandledRejection] ${message}`);
});

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // WEB_ORIGIN может содержать несколько origin через запятую
  const origins = (
    process.env.WEB_ORIGIN ?? 'http://localhost:5173'
  ).split(',');
  app.enableCors({ origin: origins, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`API готов: http://localhost:${port}/api`);
}

void bootstrap();
