import Fastify from 'fastify';
import cors from '@fastify/cors';
import stableStringify from 'fast-json-stable-stringify';
import { nanoid } from 'nanoid';
import QuickLRU from 'quick-lru';
import { RulesService } from './rules.service';
import { TaxService } from './tax.service';
import { RealtimeGateway } from './realtime';
import { PricingEngine } from './pricing.engine';
import { PriceRequest, PriceResponse, PromoRule } from './types';

const PORT = Number(process.env.API_PORT ?? 4500);

async function bootstrap() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: '*' });

  const rules = new RulesService();
  const tax = new TaxService();
  const realtime = new RealtimeGateway(app.server);
  const pricing = new PricingEngine(rules, tax);

  // Identical carts (same items, coupons, region) recur constantly while a
  // shopper tweaks quantities elsewhere on the page — cache the response
  // rather than re-running rule evaluation on every keystroke-triggered request.
  const priceCache = new QuickLRU<string, PriceResponse>({ maxSize: 500 });

  app.get('/health', async () => ({ ok: true }));

  app.get('/api/rules', async () => rules.findAll());

  app.post<{ Body: PromoRule }>('/api/admin/rules', async (request, reply) => {
    const rule = rules.addRule(request.body);
    priceCache.clear();
    realtime.broadcastRulesUpdated();
    reply.code(201);
    return rule;
  });

  app.post<{ Body: PriceRequest }>('/api/price', async (request) => {
    // Short, support-facing quote id — distinct from Fastify's internal reqId,
    // which isn't meant to be read back to a customer over the phone.
    const quoteId = nanoid(8);
    const cacheKey = stableStringify(request.body);
    const cached = priceCache.get(cacheKey);
    if (cached) {
      request.log.info({ quoteId, cache: 'hit' }, 'price quote served');
      return cached;
    }
    const result = pricing.calculate(request.body);
    priceCache.set(cacheKey, result);
    request.log.info({ quoteId, cache: 'miss' }, 'price quote served');
    return result;
  });

  await app.listen({ port: PORT, host: '0.0.0.0' });
}

bootstrap();
