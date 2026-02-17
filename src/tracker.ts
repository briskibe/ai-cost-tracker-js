import { AsyncLocalStorage } from 'node:async_hooks';
import { CostLog } from './models';
import { calculateCost } from './pricing';
import { SQLiteStorage } from './storage';
import { ManualTrackInput, StorageConfig, TrackOptions, TrackingContext } from './types';

interface UsageExtractionResult {
  model: string;
  tokensIn: number;
  tokensOut: number;
}

const trackingContextStorage = new AsyncLocalStorage<TrackingContext>();

let activeStorage: SQLiteStorage | null = null;
let defaultOrgId = 'default';

export function initTracker(options: StorageConfig): SQLiteStorage {
  if (!options.storagePath) {
    throw new Error('initTracker requires a non-empty storagePath');
  }

  if (activeStorage) {
    try {
      activeStorage.close();
    } catch {
      // no-op
    }
  }

  activeStorage = new SQLiteStorage(options.storagePath);
  defaultOrgId = options.orgId ?? 'default';
  return activeStorage;
}

export function getStorage(): SQLiteStorage {
  if (!activeStorage) {
    activeStorage = new SQLiteStorage('ai_cost_tracker.db');
  }
  return activeStorage;
}

export function runWithTrackingContext<T>(context: TrackingContext, fn: () => T): T {
  return trackingContextStorage.run(context, fn);
}

export function getTrackingContext(): TrackingContext | undefined {
  return trackingContextStorage.getStore();
}

export function trackManual(input: ManualTrackInput): CostLog {
  if (input.tokensIn < 0 || input.tokensOut < 0) {
    throw new Error('tokensIn and tokensOut must be non-negative');
  }

  const latencyMs = input.latencyMs ?? 0;
  if (latencyMs < 0) {
    throw new Error('latencyMs must be non-negative');
  }

  const timestamp = input.timestamp ?? new Date();
  const costLog: CostLog = {
    userId: input.userId,
    feature: input.feature,
    model: input.model,
    tokensIn: input.tokensIn,
    tokensOut: input.tokensOut,
    costUsd: calculateCost(input.model, input.tokensIn, input.tokensOut),
    latencyMs,
    timestamp,
    orgId: input.orgId ?? defaultOrgId,
    metadata: input.metadata ?? {},
  };

  getStorage().log(costLog);
  return costLog;
}

export async function trackCosts<T>(
  fn: () => Promise<T> | T,
  options: TrackOptions
): Promise<T> {
  const start = Date.now();

  try {
    const result = await Promise.resolve(fn());
    const latencyMs = Date.now() - start;

    try {
      const usage = extractUsage(result);
      const mergedOptions = resolveTrackOptions(options);
      trackManual({
        userId: mergedOptions.userId,
        feature: mergedOptions.feature,
        model: usage.model,
        tokensIn: usage.tokensIn,
        tokensOut: usage.tokensOut,
        latencyMs,
        metadata: mergedOptions.metadata,
        orgId: mergedOptions.orgId,
      });
    } catch (logError) {
      // Tracking should never break the app-level API path.
      console.error('Failed to log tracked API usage:', logError);
    }

    return result;
  } catch (error) {
    throw error;
  }
}

function resolveTrackOptions(options: TrackOptions): TrackOptions {
  const context = getTrackingContext();

  return {
    userId: options.userId || context?.userId || 'unknown_user',
    feature: options.feature || context?.feature || 'unknown_feature',
    metadata: {
      ...(context?.metadata ?? {}),
      ...(options.metadata ?? {}),
    },
    orgId: options.orgId ?? context?.orgId ?? defaultOrgId,
  };
}

function extractUsage(response: unknown): UsageExtractionResult {
  if (!response) {
    throw new Error('Response is empty, cannot extract usage');
  }

  if (isRecord(response)) {
    const model = readString(response, ['model', 'model_name'], 'unknown-model');
    const usageRaw = readObject(response, ['usage']);

    if (!usageRaw) {
      throw new Error('Response does not contain usage metadata');
    }

    return {
      model,
      tokensIn: readInputTokens(usageRaw),
      tokensOut: readOutputTokens(usageRaw),
    };
  }

  const model = readAnyString(response, ['model', 'model_name']) ?? 'unknown-model';
  const usage = readAnyObject(response, ['usage']);

  if (!usage) {
    throw new Error('Response does not contain usage metadata');
  }

  return {
    model,
    tokensIn: readInputTokens(usage),
    tokensOut: readOutputTokens(usage),
  };
}

function readInputTokens(usage: Record<string, unknown>): number {
  const promptTokens = readNumber(usage, ['prompt_tokens']);
  const inputTokens = readNumber(usage, ['input_tokens']);

  const cacheCreationInputTokens = readNumber(usage, ['cache_creation_input_tokens']);
  const cacheReadInputTokens = readNumber(usage, ['cache_read_input_tokens']);

  return promptTokens || inputTokens || inputTokens + cacheCreationInputTokens + cacheReadInputTokens;
}

function readOutputTokens(usage: Record<string, unknown>): number {
  const completionTokens = readNumber(usage, ['completion_tokens']);
  const outputTokens = readNumber(usage, ['output_tokens']);
  return completionTokens || outputTokens;
}

function readNumber(obj: Record<string, unknown>, keys: string[]): number {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  return 0;
}

function readString(
  obj: Record<string, unknown>,
  keys: string[],
  fallback: string
): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value;
    }
  }

  return fallback;
}

function readObject(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (isRecord(value)) {
      return value;
    }
  }

  return undefined;
}

function readAnyString(value: unknown, keys: string[]): string | undefined {
  for (const key of keys) {
    if (value && typeof value === 'object' && key in value) {
      const candidate = (value as Record<string, unknown>)[key];
      if (typeof candidate === 'string') {
        return candidate;
      }
    }
  }

  return undefined;
}

function readAnyObject(value: unknown, keys: string[]): Record<string, unknown> | undefined {
  for (const key of keys) {
    if (value && typeof value === 'object' && key in value) {
      const candidate = (value as Record<string, unknown>)[key];
      if (isRecord(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
