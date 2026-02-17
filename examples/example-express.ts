import { AsyncLocalStorage } from 'node:async_hooks';
import express, { NextFunction, Request, Response } from 'express';
import OpenAI from 'openai';
import { initTracker, trackCosts } from '../src';

interface RequestContext {
  userId: string;
  feature: string;
}

const requestContext = new AsyncLocalStorage<RequestContext>();

const storage = initTracker({
  storagePath: './express_costs.db',
  orgId: 'acme-inc',
});

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const app = express();
app.use(express.json());

app.use((req: Request, _res: Response, next: NextFunction) => {
  const userIdHeader = req.header('x-user-id');
  const userId = userIdHeader && userIdHeader.trim() ? userIdHeader : 'anonymous';
  requestContext.run({ userId, feature: req.path }, next);
});

async function runTrackedPrompt(prompt: string, featureOverride?: string) {
  const context = requestContext.getStore();
  const userId = context?.userId ?? 'anonymous';
  const feature = featureOverride ?? context?.feature ?? 'unknown-feature';

  return trackCosts(
    async () => {
      return openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
      });
    },
    {
      userId,
      feature,
      metadata: { source: 'express-example' },
    }
  );
}

app.post('/chat', async (req: Request, res: Response) => {
  try {
    const prompt = String(req.body?.prompt ?? 'Hello');
    const response = await runTrackedPrompt(prompt, 'chat');
    res.json({
      text: response.choices?.[0]?.message?.content ?? '',
      model: response.model,
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

app.post('/summarize', async (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text ?? '');
    const response = await runTrackedPrompt(`Summarize: ${text}`, 'summarize');
    res.json({
      text: response.choices?.[0]?.message?.content ?? '',
      model: response.model,
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

app.get('/costs', (_req: Request, res: Response) => {
  try {
    res.json({
      totalCostUsd: storage.getTotalCost(),
      topUsers: storage.getTopUsers(10),
      topFeatures: storage.getTopFeatures(10),
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`Express example running at http://localhost:${port}`);
});
