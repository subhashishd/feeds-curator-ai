/**
 * Structured logging with Winston
 * Next.js compatible (no worker threads)
 *
 * Features:
 * - JSON structured logs for easy parsing
 * - Console output with color formatting (dev) or JSON (prod)
 * - Stack traces for errors
 * - Compatible with Vercel/Railway logs
 */

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import * as fs from 'fs';
import * as path from 'path';
import { config } from './config';

const isDev = config.NODE_ENV === 'development';
const logLevel = config.LOG_LEVEL || 'info';

// Ensure log directories exist
const logsRoot = path.join(process.cwd(), 'logs');
const agentLogsDir = path.join(logsRoot, 'agents');
try {
  if (!fs.existsSync(logsRoot)) fs.mkdirSync(logsRoot, { recursive: true });
  if (!fs.existsSync(agentLogsDir)) fs.mkdirSync(agentLogsDir, { recursive: true });
} catch {}

// JSON format for production
const jsonFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

// Custom log levels with trace
const levels = {
  trace: 0,
  debug: 1,
  info: 2,
  warn: 3,
  error: 4,
};

const colors = {
  trace: 'grey',
  debug: 'blue',
  info: 'green',
  warn: 'yellow',
  error: 'red',
};

// Human-readable format for development
const prettyFormat = winston.format.combine(
  winston.format.colorize({ colors }),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ level, message, timestamp, stack, ...meta }) => {
    const ctx = meta?.context ? ` [${meta.context}]` : '';
    // Serialize meta objects properly, especially errors
    let rest = '';
    if (Object.keys(meta).length > 0) {
      try {
        rest = ` ${JSON.stringify(meta, (key, value) => {
          if (value instanceof Error) {
            return {
              message: value.message,
              stack: value.stack,
              name: value.name,
            };
          }
          return value;
        })}`;
      } catch (e) {
        rest = ` ${String(meta)}`;
      }
    }
    return `${timestamp} ${level}${ctx}: ${stack || message}${rest}`;
  })
);

export const logger = winston.createLogger({
  levels,
  level: logLevel,
  format: isDev ? prettyFormat : jsonFormat,
  defaultMeta: { service: 'feeds-curator-ai' },
  transports: [
    new winston.transports.Console(),
    // App-wide rolling file
    new DailyRotateFile({
      dirname: logsRoot,
      filename: 'app-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '10m',
      maxFiles: '14d',
      level: logLevel,
    }),
  ],
});

// Helper: create a dedicated per-agent logger that writes to its own rolling file
export function getAgentLogger(agentName: string) {
  return winston.createLogger({
    levels,
    level: logLevel,
    format: isDev ? prettyFormat : jsonFormat,
    defaultMeta: { service: 'feeds-curator-ai', agent: agentName },
    transports: [
      new winston.transports.Console(),
      new DailyRotateFile({
        dirname: agentLogsDir,
        filename: `${agentName}-%DATE%.log`,
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '10m',
        maxFiles: '14d',
        level: logLevel,
      }),
    ],
  });
}

// Backward-compatible helper to create contextual child logger
export const createLogger = (context: string) => logger.child({ context });
