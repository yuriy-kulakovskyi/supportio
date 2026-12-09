// Must stay first: later imports may read process.env while loading.
import './infrastructure/config/load-env';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Knowledge documents arrive as JSON with up to 2 MB of text; escaping can
  // grow that, so the limit leaves room above it.
  app.useBodyParser('json', { limit: '3mb' });
  // On SIGTERM or Ctrl-C, lets the outbox relay finish its batch first.
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
