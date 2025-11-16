/**
 * Redis client for caching and job queue
 * Uses ioredis with connection pooling
 */

import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../logger';

const redisLogger = logger.child({ context: 'redis' });

// Create Redis client
export const redis = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,
});

// Event handlers
redis.on('connect', () => {
  redisLogger.info('Redis connected');
});

redis.on('error', (error) => {
  redisLogger.error('Redis connection error', { error });
});

redis.on('close', () => {
  redisLogger.warn('Redis connection closed');
});

// Graceful shutdown
process.on('beforeExit', async () => {
  await redis.quit();
});

// Helper functions for common operations

/**
 * Get cached value with automatic JSON parsing
 */
export async function getCached<T>(key: string): Promise<T | null> {
  const value = await redis.get(key);
  if (!value) return null;
  
  try {
    return JSON.parse(value) as T;
  } catch {
    return value as T;
  }
}

/**
 * Set cached value with automatic JSON stringification
 */
export async function setCached(
  key: string,
  value: unknown,
  ttlSeconds?: number
): Promise<void> {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  
  if (ttlSeconds) {
    await redis.setex(key, ttlSeconds, serialized);
  } else {
    await redis.set(key, serialized);
  }
}

/**
 * Delete cache keys by pattern
 */
export async function deleteCachePattern(pattern: string): Promise<number> {
  const keys = await redis.keys(pattern);
  if (keys.length === 0) return 0;
  
  return await redis.del(...keys);
}
