/**
 * In-memory SQLite stand-in for Cloudflare D1, backed by `node:sqlite`.
 *
 * Runs the real migration file on construction so the store / webhook tests
 * exercise the actual schema, foreign keys and `ON CONFLICT` clauses — not a
 * hand-written imitation. Deliberately minimal: only what D1Database exposes.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/types';

const MIGRATION = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');

/**
 * Count `?` placeholders outside string literals and quoted identifiers.
 * node:sqlite silently binds *missing* parameters as NULL, whereas D1 (and
 * sqlite3_bind on the real platform) rejects a statement whose placeholder
 * count does not match the bound values — so the fake checks explicitly.
 */
function countPlaceholders(sql: string): number {
  let count = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      if (ch === quote) {
        if (sql[i + 1] === quote) i++; // escaped '' / ""
        else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '?') count++;
  }
  return count;
}

/** D1 binds `undefined` as NULL and booleans as 0/1; mirror that here. */
function toSqlValue(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value as SQLInputValue;
}

class FakeStatement implements D1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  /** D1 statements are immutable once bound: returns a new statement. */
  bind(...values: unknown[]): D1PreparedStatement {
    return new FakeStatement(this.db, this.sql, [...this.values, ...values.map(toSqlValue)]);
  }

  private prepare(): StatementSync {
    const placeholders = countPlaceholders(this.sql);
    if (placeholders !== this.values.length) {
      throw new Error(
        `column index out of range: ${this.values.length} value(s) bound for ${placeholders} placeholder(s)`,
      );
    }
    return this.db.prepare(this.sql);
  }

  async first<T = unknown>(colName?: string): Promise<T | null> {
    const row = this.prepare().get(...this.values) as Record<string, unknown> | undefined;
    if (row === undefined) return null;
    return (colName === undefined ? row : row[colName]) as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const info = this.prepare().run(...this.values);
    return {
      success: true,
      results: [],
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    };
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const results = this.prepare().all(...this.values) as T[];
    return { success: true, results, meta: {} };
  }

  async raw<T = unknown[]>(_options?: { columnNames?: boolean }): Promise<T[]> {
    const rows = this.prepare().all(...this.values) as Record<string, unknown>[];
    // `Object.values` (not node:sqlite's deprecated `.raw()`) keeps column order.
    // Each row is an array of column values in declaration order, like D1.
    return rows.map((row) => Object.values(row) as T);
  }
}

export class FakeD1 implements D1Database {
  private readonly db = new DatabaseSync(':memory:');

  constructor() {
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(MIGRATION);
  }

  prepare(query: string): D1PreparedStatement {
    return new FakeStatement(this.db, query);
  }

  async exec(query: string): Promise<D1Result> {
    this.db.exec(query);
    return { success: true, results: [], meta: {} };
  }

  /** D1 `batch()` is a single transaction: all statements commit or none do. */
  async batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    if (statements.length === 0) return [];
    this.db.exec('BEGIN');
    try {
      const out: D1Result<T>[] = [];
      for (const statement of statements) {
        if (!(statement instanceof FakeStatement)) {
          throw new Error('FakeD1.batch() only accepts statements prepared by this FakeD1');
        }
        out.push(await statement.run<T>());
      }
      this.db.exec('COMMIT');
      return out;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}