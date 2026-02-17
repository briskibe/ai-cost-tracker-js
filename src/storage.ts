import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { CostLog } from './models';
import { FilterOptions, TopFeatureResult, TopUserResult } from './types';

interface WhereClause {
  whereSql: string;
  params: Array<string | number>;
}

export class SQLiteStorage {
  private readonly db: Database.Database;

  constructor(storagePath: string) {
    const resolvedPath = path.resolve(storagePath);
    const parentDir = path.dirname(resolvedPath);
    fs.mkdirSync(parentDir, { recursive: true });

    this.db = new Database(resolvedPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.initDb();
  }

  public initDb(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cost_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        feature TEXT NOT NULL,
        model TEXT NOT NULL,
        tokens_in INTEGER NOT NULL,
        tokens_out INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        latency_ms INTEGER NOT NULL,
        timestamp TEXT NOT NULL,
        org_id TEXT,
        metadata TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_cost_logs_user_id ON cost_logs (user_id);
      CREATE INDEX IF NOT EXISTS idx_cost_logs_feature ON cost_logs (feature);
      CREATE INDEX IF NOT EXISTS idx_cost_logs_model ON cost_logs (model);
      CREATE INDEX IF NOT EXISTS idx_cost_logs_timestamp ON cost_logs (timestamp);
      CREATE INDEX IF NOT EXISTS idx_cost_logs_org_id ON cost_logs (org_id);
    `);
  }

  public log(costLog: CostLog): void {
    const stmt = this.db.prepare(`
      INSERT INTO cost_logs (
        user_id,
        feature,
        model,
        tokens_in,
        tokens_out,
        cost_usd,
        latency_ms,
        timestamp,
        org_id,
        metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      costLog.userId,
      costLog.feature,
      costLog.model,
      costLog.tokensIn,
      costLog.tokensOut,
      costLog.costUsd,
      costLog.latencyMs,
      costLog.timestamp.toISOString(),
      costLog.orgId ?? null,
      JSON.stringify(costLog.metadata ?? {})
    );
  }

  public getTotalCost(filters?: FilterOptions): number {
    const { whereSql, params } = this.buildWhereClause(filters);
    const query = `SELECT COALESCE(SUM(cost_usd), 0.0) AS total FROM cost_logs ${whereSql}`;
    const row = this.db.prepare(query).get(...params) as { total: number } | undefined;
    return row?.total ?? 0;
  }

  public getTopUsers(limit = 10): TopUserResult[] {
    const rows = this.db
      .prepare(
        `
        SELECT
          user_id as userId,
          SUM(cost_usd) as cost,
          COUNT(*) as count
        FROM cost_logs
        GROUP BY user_id
        ORDER BY cost DESC
        LIMIT ?
        `
      )
      .all(limit) as TopUserResult[];

    return rows;
  }

  public getTopFeatures(limit = 10): TopFeatureResult[] {
    const rows = this.db
      .prepare(
        `
        SELECT
          feature,
          SUM(cost_usd) as cost,
          COUNT(*) as count
        FROM cost_logs
        GROUP BY feature
        ORDER BY cost DESC
        LIMIT ?
        `
      )
      .all(limit) as TopFeatureResult[];

    return rows;
  }

  public close(): void {
    this.db.close();
  }

  private buildWhereClause(filters?: FilterOptions): WhereClause {
    if (!filters) {
      return { whereSql: '', params: [] };
    }

    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters.userId) {
      clauses.push('user_id = ?');
      params.push(filters.userId);
    }

    if (filters.feature) {
      clauses.push('feature = ?');
      params.push(filters.feature);
    }

    if (filters.orgId) {
      clauses.push('org_id = ?');
      params.push(filters.orgId);
    }

    if (filters.model) {
      clauses.push('model = ?');
      params.push(filters.model);
    }

    if (filters.startTime) {
      clauses.push('timestamp >= ?');
      params.push(this.toIsoTime(filters.startTime));
    }

    if (filters.endTime) {
      clauses.push('timestamp <= ?');
      params.push(this.toIsoTime(filters.endTime));
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return { whereSql, params };
  }

  private toIsoTime(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }
}
