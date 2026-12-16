import { fromSources, type Review } from './model.ts'

const files: [string, string, string][] = [
  [
    'src/middleware/rateLimit.ts',
    `import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { logger } from '../utils/logger';

const requests = new Map<string, number>();
const WINDOW_MS = 60 * 1000;

export function rateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip;
  const count = requests.get(key) || 0;

  if (count >= config.maxRequests) {
    logger.warn('Rate limit exceeded');
    return res.status(429).json({ error: 'Too many requests' });
  }

  requests.set(key, count + 1);
  next();
}
`,
    `import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { RateLimiter } from '../services/RateLimiter';
import { RateLimitOptions } from '../types/rateLimit';
import { getClientKey } from '../utils/clientKey';
import { logger } from '../utils/logger';

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 100;

export function rateLimit(options: RateLimitOptions = {}) {
  const limiter = new RateLimiter({
    windowMs: options.windowMs ?? DEFAULT_WINDOW_MS,
    maxRequests: options.maxRequests ?? DEFAULT_MAX_REQUESTS,
    prefix: config.rateLimit.prefix,
  });

  return async (req: Request, res: Response, next: NextFunction) => {
    const key = getClientKey(req);

    try {
      const result = await limiter.consume(key);
      res.setHeader('X-RateLimit-Remaining', result.remaining);

      if (!result.allowed) {
        res.setHeader('Retry-After', result.retryAfter);
        return res.status(429).json({ error: 'Too many requests' });
      }

      return next();
    } catch (error) {
      logger.error('Rate limiter unavailable', error);
      return next();
    }
  };
}
`,
  ],
  [
    'src/middleware/auth.ts',
    `import { verify } from '../services/tokens';

export function auth(req, res, next) {
  const token = req.headers.authorization;
  if (!token) return res.sendStatus(401);
  req.user = verify(token);
  next();
}
`,
    `import { verify } from '../services/tokens';
import { rateLimit } from './rateLimit';

const limitLogin = rateLimit({ maxRequests: 10 });

export function auth(req, res, next) {
  const token = req.headers.authorization;
  if (!token) return res.sendStatus(401);
  req.user = verify(token);
  return limitLogin(req, res, next);
}
`,
  ],
  [
    'src/services/RateLimiter.ts',
    '',
    `import { redis } from './redis';
import type { RateLimitOptions, LimitResult } from '../types/rateLimit';

export class RateLimiter {
  private readonly max: number;
  private readonly window: number;
  private readonly prefix: string;

  constructor(options: Required<RateLimitOptions>) {
    this.max = options.maxRequests;
    this.window = options.windowMs;
    this.prefix = options.prefix;
  }

  async consume(key: string): Promise<LimitResult> {
    const bucket = Math.floor(Date.now() / this.window);
    const id = [this.prefix, key, bucket].join(':');
    const count = await redis.incr(id);

    if (count === 1) {
      await redis.pexpire(id, this.window);
    }

    console.debug('Current request count', count);
    return {
      allowed: count <= this.max,
      remaining: Math.max(0, this.max - count),
      retryAfter: Math.ceil((this.window - Date.now() % this.window) / 1000),
    };
  }

  async reset(key: string) {
    const bucket = Math.floor(Date.now() / this.window);
    await redis.del([this.prefix, key, bucket].join(':'));
  }
}
`,
  ],
  [
    'src/services/redis.ts',
    `import Redis from 'ioredis';

export const redis = new Redis();
`,
    `import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';

export const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 2,
  lazyConnect: true,
  connectTimeout: 2000,
});

redis.on('error', (err) => {
  logger.error('Redis connection failed', err);
});
`,
  ],
  [
    'src/config/index.ts',
    `export const config = {
  port: Number(process.env.PORT ?? 3000),
  maxRequests: 100,
};
`,
    `export const config = {
  port: Number(process.env.PORT ?? 3000),
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },
  rateLimit: {
    prefix: process.env.RATE_LIMIT_PREFIX ?? 'api',
    enabled: process.env.RATE_LIMIT_ENABLED !== 'false',
  },
};
`,
  ],
  [
    'src/types/rateLimit.ts',
    '',
    `export interface RateLimitOptions {
  windowMs?: number;
  maxRequests?: number;
  prefix?: string;
}

export interface LimitResult {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}
`,
  ],
  [
    'src/utils/clientKey.ts',
    '',
    `import type { Request } from 'express';

// TODO: support authenticated service accounts
export function getClientKey(req: Request): string {
  const user = (req as any).user;
  if (user?.id) {
    return 'user:' + user.id;
  }

  return 'ip:' + req.ip;
}
`,
  ],
  [
    'src/app.ts',
    `import express from 'express';
import { rateLimit } from './middleware/rateLimit';
import { routes } from './routes';

const app = express();

app.use(express.json());
app.use(rateLimit);
app.use('/api', routes);

export { app };
`,
    `import express from 'express';
import { config } from './config';
import { rateLimit } from './middleware/rateLimit';
import { routes } from './routes';

const app = express();

app.use(express.json());

if (config.rateLimit.enabled) {
  app.use('/api', rateLimit());
}

app.use('/api', routes);

export { app };
`,
  ],
  [
    'tests/rateLimit.test.ts',
    '',
    `import { describe, test, expect, beforeEach } from 'vitest';
import { RateLimiter } from '../src/services/RateLimiter';

describe('RateLimiter', () => {
  const limiter = new RateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    prefix: 'test',
  });

  beforeEach(async () => {
    await limiter.reset('client');
  });

  test('decrements the remaining request quota', async () => {
    const result = await limiter.consume('client');
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(1);
  });

  test('rejects a request over the limit', async () => {
    await limiter.consume('client');
    await limiter.consume('client');
    const result = await limiter.consume('client');

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  test('tracks each client separately', async () => {
    await limiter.consume('client');
    await limiter.consume('client');
    await limiter.reset('other');
    expect((await limiter.consume('other')).allowed).toBe(true);
  });
});
`,
  ],
  [
    '.env.example',
    'PORT=3000\n',
    'PORT=3000\nREDIS_URL=redis://localhost:6379\nRATE_LIMIT_PREFIX=api\nRATE_LIMIT_ENABLED=true\n',
  ],
  [
    'package.json',
    `{
  "name": "@orbit/api-gateway",
  "dependencies": {
    "express": "^4.21.1",
    "ioredis": "^4.28.5"
  }
}
`,
    `{
  "name": "@orbit/api-gateway",
  "dependencies": {
    "express": "^4.21.1",
    "ioredis": "^5.6.1"
  },
  "devDependencies": {
    "vitest": "^3.2.0"
  }
}
`,
  ],
  [
    'README.md',
    '# API Gateway\n',
    `# API Gateway

## Rate limiting

Requests to the API use a shared Redis counter. The default window
allows 100 requests per minute for each client.

- Set REDIS_URL to point to a Redis instance.
- Set RATE_LIMIT_PREFIX for each environment.
- Set RATE_LIMIT_ENABLED=false to disable limits locally.

When the quota is exceeded the gateway responds with HTTP 429.
The Retry-After header indicates how long to wait in seconds.
`,
  ],
]
export function example(): Review {
  return {
    example: true,
    project: 'orbit / api-gateway',
    title: 'Add Redis-backed rate limiting to API routes',
    iid: 248,
    state: 'opened',
    pipeline: 'success',
    author: 'Maya Chen',
    source: 'feat/rate-limiting',
    target: 'main',
    key: 'sample-1',
    detail:
      'Replace per-process counters with shared Redis windows so that limits work across gateway replicas. Includes route middleware, configuration, and tests.',
    files: files.map(([path, a, b], i) => fromSources(path, a, b, i)),
    revisions: [
      { id: '4ac6e82', title: 'Implement the Redis limiter and configuration', kind: 'Commit' },
      { id: '97b18fa', title: 'Enforce limits on API routes', kind: 'Commit' },
      { id: '09f22cb', title: 'Cover the request window and document setup', kind: 'Commit' },
    ],
    threads: [
      {
        id: '1',
        path: files[0][0],
        next: 33,
        resolvable: true,
        notes: [
          {
            id: 1,
            body: 'Should we allow requests through when Redis is unavailable? Let’s document the fallback.',
            author: 'Leo Park',
          },
        ],
      },
      {
        id: '2',
        path: files[2][0],
        next: 18,
        resolvable: true,
        notes: [
          { id: 2, body: 'Could we update the counter and expiry atomically?', author: 'Ava Ellis' },
        ],
      },
    ],
  }
}
export const exampleCommits: Record<string, number[]> = {
  '4ac6e82': [2, 3, 4, 5, 9, 10],
  '97b18fa': [0, 1, 6, 7],
  '09f22cb': [8, 11],
}
