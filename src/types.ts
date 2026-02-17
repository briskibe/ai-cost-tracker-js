export interface TrackOptions {
  userId: string;
  feature: string;
  metadata?: Record<string, any>;
  orgId?: string;
}

export interface FilterOptions {
  userId?: string;
  feature?: string;
  orgId?: string;
  model?: string;
  startTime?: Date | string;
  endTime?: Date | string;
}

export interface StorageConfig {
  storagePath: string;
  orgId?: string;
}

export interface ModelPricing {
  input: number;
  output: number;
}

export interface TopUserResult {
  userId: string;
  cost: number;
  count: number;
}

export interface TopFeatureResult {
  feature: string;
  cost: number;
  count: number;
}

export interface TrackingContext {
  userId?: string;
  feature?: string;
  metadata?: Record<string, any>;
  orgId?: string;
}

export interface ManualTrackInput {
  userId: string;
  feature: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs?: number;
  metadata?: Record<string, any>;
  orgId?: string;
  timestamp?: Date;
}
