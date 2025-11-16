/**
 * PostSharp-style autonomous tracing for Node/TypeScript
 * - Logs function entry with parameters
 * - Logs function exit with return value and duration
 * - Logs any exceptions
 * - Works with per-agent Winston loggers
 */
import { randomUUID } from 'crypto';

export type TraceLogger = {
  trace: (o: any) => void;
};

const callStack: string[] = [];

function getCallDepth(): string {
  return '  '.repeat(callStack.length);
}

export async function trace<T>(
  logger: TraceLogger,
  fnName: string,
  args: Record<string, any> | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const traceId = randomUUID().substring(0, 8);
  const callId = `${fnName}[${traceId}]`;
  const depth = getCallDepth();
  const startMs = Date.now();

  try {
    callStack.push(fnName);
    const argStr = args ? Object.entries(args).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v).substring(0, 100)}`).join(', ') : '';
    logger.trace({ msg: `${depth}→ ${callId} enter`, args: argStr });

    const result = await fn();

    const resultStr = typeof result === 'string' ? result : JSON.stringify(result).substring(0, 200);
    logger.trace({
      msg: `${depth}← ${callId} exit [${Date.now() - startMs}ms]`,
      result: resultStr,
    });
    return result;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.trace({
      msg: `${depth}✗ ${callId} error [${Date.now() - startMs}ms]`,
      error: errorMsg,
    });
    throw error;
  } finally {
    callStack.pop();
  }
}

export function traceSync<T>(
  logger: TraceLogger,
  fnName: string,
  args: Record<string, any> | undefined,
  fn: () => T
): T {
  const traceId = randomUUID().substring(0, 8);
  const callId = `${fnName}[${traceId}]`;
  const depth = getCallDepth();
  const startMs = Date.now();

  try {
    callStack.push(fnName);
    const argStr = args ? Object.entries(args).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v).substring(0, 100)}`).join(', ') : '';
    logger.trace({ msg: `${depth}→ ${callId} enter`, args: argStr });

    const result = fn();

    const resultStr = typeof result === 'string' ? result : JSON.stringify(result).substring(0, 200);
    logger.trace({
      msg: `${depth}← ${callId} exit [${Date.now() - startMs}ms]`,
      result: resultStr,
    });
    return result;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.trace({
      msg: `${depth}✗ ${callId} error [${Date.now() - startMs}ms]`,
      error: errorMsg,
    });
    throw error;
  } finally {
    callStack.pop();
  }
}
