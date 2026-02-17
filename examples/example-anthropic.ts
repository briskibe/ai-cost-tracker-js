import Anthropic from '@anthropic-ai/sdk';
import { initTracker, trackCosts } from '../src';

const storage = initTracker({
  storagePath: './anthropic_costs.db',
  orgId: 'acme-inc',
});

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function askClaude(userId: string, prompt: string) {
  return trackCosts(
    async () => {
      return anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
      });
    },
    {
      userId,
      feature: 'chat',
      metadata: { source: 'example-anthropic' },
    }
  );
}

async function classifyTicket(userId: string, ticket: string) {
  return trackCosts(
    async () => {
      return anthropic.messages.create({
        model: 'claude-haiku-3.5',
        max_tokens: 200,
        messages: [{ role: 'user', content: `Classify this support ticket: ${ticket}` }],
      });
    },
    {
      userId,
      feature: 'ticket-classifier',
      metadata: { source: 'example-anthropic' },
    }
  );
}

async function main(): Promise<void> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is required');
  }

  await askClaude('user_456', 'Write a concise product release announcement.');
  await classifyTicket('user_456', 'My integration stopped syncing data after yesterday.');

  console.log('Total cost USD:', storage.getTotalCost());
  console.log('Top users:', storage.getTopUsers(5));
  console.log('Top features:', storage.getTopFeatures(5));

  storage.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
