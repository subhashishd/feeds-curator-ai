/**
 * Application configuration with Zod validation
 * All environment variables are validated at startup
 */

import { z } from 'zod';

const envSchema = z.object({
  // Database
  DATABASE_URL: z.string().url(),
  
  // Redis
  REDIS_URL: z.string().url(),
  
  // AI Services
  CLAUDE_API_KEY: z.string().min(1, 'Claude API key is required'),
  CLAUDE_MODEL: z.string().default('claude-sonnet-4-5-20250929'),
  JINA_API_KEY: z.string().min(1, 'Jina API key is required'),
  
  // Web Search API (SerpAPI: 250 free calls/month)
  WEB_SEARCH_API_KEY: z.string().optional(),
  WEB_SEARCH_API_TYPE: z.enum(['serper', 'serpapi', 'google']).default('serpapi'),
  
  // Clerk Authentication
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_SECRET_KEY: z.string().optional(),
  CLERK_WEBHOOK_SECRET: z.string().optional(),
  
  // Feature Flags
  ENABLE_REAL_TIME_SUMMARIZATION: z
    .string()
    .default('false')
    .transform((val) => val === 'true'),
  ENABLE_DAILY_BATCH_ONLY: z
    .string()
    .default('true')
    .transform((val) => val === 'true'),
  MAX_ARTICLES_PER_DAY: z.coerce.number().default(100),
  CACHE_TTL_HOURS: z.coerce.number().default(24),
  
  // Observability (optional for local dev)
  SENTRY_DSN: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
  
  // App Config
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
});

// Parse and validate environment variables
const parseEnv = () => {
  try {
    return envSchema.parse(process.env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('❌ Invalid environment variables:');
      error.errors.forEach((err) => {
        console.error(`  - ${err.path.join('.')}: ${err.message}`);
      });
      process.exit(1);
    }
    throw error;
  }
};

export const config = parseEnv();

// Export typed config object
export type Config = z.infer<typeof envSchema>;

// Helper functions
export const isDevelopment = config.NODE_ENV === 'development';
export const isProduction = config.NODE_ENV === 'production';
export const isTest = config.NODE_ENV === 'test';
