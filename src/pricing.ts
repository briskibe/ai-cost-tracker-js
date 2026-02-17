import { ModelPricing } from './types';

export const PRICING: Record<string, ModelPricing> = {
  'gpt-4': { input: 30.0, output: 60.0 },
  'gpt-4-turbo': { input: 10.0, output: 30.0 },
  'gpt-4o': { input: 5.0, output: 15.0 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-3.5-turbo': { input: 0.5, output: 1.5 },
  'claude-opus-4': { input: 15.0, output: 75.0 },
  'claude-sonnet-4': { input: 3.0, output: 15.0 },
  'claude-sonnet-3.5': { input: 3.0, output: 15.0 },
  'claude-haiku-3.5': { input: 0.8, output: 4.0 },
};

const ALIASES: Record<string, string> = {
  'claude-3-5-sonnet': 'claude-sonnet-3.5',
  'claude-3-5-haiku': 'claude-haiku-3.5',
  'claude-3-opus': 'claude-opus-4',
};

function normalizeModelName(model: string): string {
  return model.trim().toLowerCase().replace(/_/g, '-');
}

function resolveModelKey(model: string): string {
  const normalized = normalizeModelName(model);

  if (normalized in PRICING) {
    return normalized;
  }

  for (const [prefix, canonical] of Object.entries(ALIASES)) {
    if (normalized.startsWith(prefix)) {
      return canonical;
    }
  }

  const keysBySpecificity = Object.keys(PRICING).sort((a, b) => b.length - a.length);
  for (const key of keysBySpecificity) {
    if (normalized.startsWith(key) || normalized.includes(key)) {
      return key;
    }
  }

  throw new Error(`Unsupported model for pricing: ${model}`);
}

export function getModelPricing(model: string): ModelPricing {
  const key = resolveModelKey(model);
  return PRICING[key];
}

export function calculateCost(model: string, tokensIn: number, tokensOut: number): number {
  if (tokensIn < 0 || tokensOut < 0) {
    throw new Error('Token counts must be non-negative');
  }

  const pricing = getModelPricing(model);
  const inputCost = (tokensIn / 1_000_000) * pricing.input;
  const outputCost = (tokensOut / 1_000_000) * pricing.output;

  return inputCost + outputCost;
}
