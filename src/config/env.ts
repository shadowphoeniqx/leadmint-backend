import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().default(8080),
  NODE_ENV: z.string().default('development'),
  APP_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-4.1-mini'),
  SEARCH_PROVIDER: z.enum(['tavily']).default('tavily'),
  TAVILY_API_KEY: z.string().optional(),
  CRAWLER_USER_AGENT: z.string().default('LeadMintBot/0.1 (+contact: hello@example.com)'),
  CRAWLER_TIMEOUT_MS: z.coerce.number().default(12000),
  CRAWLER_MAX_PAGES_PER_COMPANY: z.coerce.number().default(6),
  CRAWLER_DELAY_MS: z.coerce.number().default(750),
  CRAWLER_MAX_BYTES: z.coerce.number().default(1_500_000),
  API_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60_000),
  API_RATE_LIMIT_MAX: z.coerce.number().default(180),
  PIPELINE_RATE_LIMIT_MAX: z.coerce.number().default(12),
  API_TRUST_PROXY: z.coerce.boolean().default(false),
  PIPELINE_EXECUTION_MODE: z.enum(['inline', 'queue']).default('inline'),
  PIPELINE_WORKER_POLL_MS: z.coerce.number().default(5000),
  PIPELINE_WORKER_IDLE_LOG_MS: z.coerce.number().default(60000),
  ORG_MONTHLY_CAMPAIGN_LIMIT: z.coerce.number().default(100),
  ORG_MONTHLY_PIPELINE_RUN_LIMIT: z.coerce.number().default(250)
});

export const env = EnvSchema.parse(process.env);
