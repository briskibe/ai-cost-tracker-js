import fs from 'node:fs';
import path from 'node:path';
import { calculateCost, getModelPricing } from '../src/pricing';
import { SQLiteStorage } from '../src/storage';
import { initTracker, trackCosts } from '../src/tracker';

function makeDbPath(name: string): string {
  return path.join(__dirname, `${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
}

describe('pricing', () => {
  test('calculates cost for GPT models', () => {
    const cost = calculateCost('gpt-4o-mini', 1000, 500);
    expect(cost).toBeCloseTo((1000 / 1_000_000) * 0.15 + (500 / 1_000_000) * 0.6, 12);
  });

  test('resolves partial model names', () => {
    const pricing = getModelPricing('gpt-4-0125-preview');
    expect(pricing).toEqual({ input: 30, output: 60 });
  });

  test('supports anthropic aliases', () => {
    const pricing = getModelPricing('claude-3-5-sonnet-20241022');
    expect(pricing).toEqual({ input: 3, output: 15 });
  });
});

describe('storage', () => {
  test('logs data and returns aggregate stats', () => {
    const dbPath = makeDbPath('storage-test');
    const storage = new SQLiteStorage(dbPath);

    storage.log({
      userId: 'user_a',
      feature: 'chat',
      model: 'gpt-4o-mini',
      tokensIn: 1000,
      tokensOut: 300,
      costUsd: 0.00033,
      latencyMs: 120,
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
      orgId: 'org_1',
      metadata: { reqId: 'a' },
    });

    storage.log({
      userId: 'user_b',
      feature: 'summarize',
      model: 'gpt-4o',
      tokensIn: 2000,
      tokensOut: 800,
      costUsd: 0.022,
      latencyMs: 320,
      timestamp: new Date('2026-01-01T00:00:01.000Z'),
      orgId: 'org_1',
      metadata: { reqId: 'b' },
    });

    expect(storage.getTotalCost()).toBeCloseTo(0.02233, 8);
    expect(storage.getTotalCost({ feature: 'chat' })).toBeCloseTo(0.00033, 8);

    const topUsers = storage.getTopUsers(2);
    expect(topUsers[0].userId).toBe('user_b');
    expect(topUsers[0].count).toBe(1);

    const topFeatures = storage.getTopFeatures(2);
    expect(topFeatures[0].feature).toBe('summarize');
    expect(topFeatures[0].count).toBe(1);

    storage.close();
    fs.rmSync(dbPath, { force: true });
  });
});

describe('tracker wrapper', () => {
  test('tracks OpenAI-style responses', async () => {
    const dbPath = makeDbPath('tracker-openai');
    const storage = initTracker({ storagePath: dbPath, orgId: 'org_123' });

    const response = await trackCosts(
      async () => ({
        model: 'gpt-4o-mini',
        usage: {
          prompt_tokens: 1500,
          completion_tokens: 500,
        },
      }),
      {
        userId: 'user_123',
        feature: 'chat',
      }
    );

    expect(response.model).toBe('gpt-4o-mini');
    expect(storage.getTotalCost()).toBeGreaterThan(0);
    expect(storage.getTopUsers(1)[0].userId).toBe('user_123');

    storage.close();
    fs.rmSync(dbPath, { force: true });
  });

  test('tracks Anthropic-style responses', async () => {
    const dbPath = makeDbPath('tracker-anthropic');
    const storage = initTracker({ storagePath: dbPath, orgId: 'org_abc' });

    await trackCosts(
      () =>
        Promise.resolve({
          model: 'claude-sonnet-4-20250514',
          usage: {
            input_tokens: 2200,
            output_tokens: 400,
          },
        }),
      {
        userId: 'user_456',
        feature: 'support_bot',
        metadata: { route: '/v1/support' },
      }
    );

    expect(storage.getTotalCost()).toBeGreaterThan(0);

    const topFeatures = storage.getTopFeatures(1);
    expect(topFeatures[0].feature).toBe('support_bot');

    storage.close();
    fs.rmSync(dbPath, { force: true });
  });
});
