import OpenAI from 'openai';
import { initTracker, trackCosts } from '../src';

const storage = initTracker({
  storagePath: './openai_costs.db',
  orgId: 'acme-inc',
});

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function chat(userId: string, prompt: string) {
  return trackCosts(
    async () => {
      return openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
      });
    },
    {
      userId,
      feature: 'chat',
      metadata: { source: 'example-openai' },
    }
  );
}

async function summarize(userId: string, text: string) {
  return trackCosts(
    async () => {
      return openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: 'Summarize text in three bullet points.' },
          { role: 'user', content: text },
        ],
      });
    },
    {
      userId,
      feature: 'summarize',
      metadata: { source: 'example-openai' },
    }
  );
}

async function main(): Promise<void> {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required');
  }

  await chat('user_123', 'What is retrieval-augmented generation?');
  await summarize('user_123', 'TypeScript is a strongly typed programming language that builds on JavaScript.');

  console.log('Total cost USD:', storage.getTotalCost());
  console.log('Top users:', storage.getTopUsers(5));
  console.log('Top features:', storage.getTopFeatures(5));

  storage.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
