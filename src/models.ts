export interface CostLog {
  userId: string;
  feature: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  timestamp: Date;
  orgId?: string;
  metadata?: Record<string, any>;
}
