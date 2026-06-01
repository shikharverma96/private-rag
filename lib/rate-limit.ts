import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Per-user rate limits. Production requirement:
//   - chat: 30 / hour
//   - upload: 10 / hour
//
// If Upstash creds missing, exports a permissive limiter so local dev
// without Redis still works. Production deployments MUST provide creds.

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = url && token ? new Redis({ url, token }) : null;

function makeLimiter(prefix: string, limit: number, window: `${number} ${"s" | "m" | "h" | "d"}`) {
  if (!redis) {
    return {
      limit: async (_id: string) => ({ success: true, remaining: limit, reset: Date.now() + 3600_000 }),
    } as const;
  }
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, window),
    analytics: false,
    prefix,
  });
}

export const chatLimiter = makeLimiter("rl:chat", 30, "1 h");
export const uploadLimiter = makeLimiter("rl:upload", 10, "1 h");
