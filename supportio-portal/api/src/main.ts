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
  // Behind proxies (ngrok, the ingress) the client's address arrives in
  // X-Forwarded-For, and the IP rate limit keys by it. Trust exactly the real
  // number of hops: one more, and a client could choose its own IP.
  app.set('trust proxy', trustProxyHops());
  // On SIGTERM or Ctrl-C, lets the outbox relay finish its batch first.
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}

function trustProxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS ?? '0';
  const hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new Error(`TRUST_PROXY_HOPS must be a whole number, got "${raw}"`);
  }
  return hops;
}

void bootstrap();
