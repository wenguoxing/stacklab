import { describe, expect, it } from 'vitest';
import { FakeD1 } from './fakeD1';

const insertCustomer = (id: string, email = '') =>
  "INSERT INTO customers (customer_id, email, created_at, updated_at) VALUES ('" +
  id +
  "', '" +
  email +
  "', '2026-01-01T00:00:00.000000Z', '2026-01-01T00:00:00.000000Z')";

describe('FakeD1 — node:sqlite stand-in for Cloudflare D1', () => {
  it('runs the real migration on construction', async () => {
    const db = new FakeD1();
    const { results } = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(
      expect.arrayContaining(['customers', 'subscriptions', 'transactions']),
    );
  });

  it('bind / run / first / all / raw', async () => {
    const db = new FakeD1();
    const inserted = await db
      .prepare('INSERT INTO customers (customer_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind('ctm_1', 'a@b.c', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
      .run();
    expect(inserted.success).toBe(true);
    expect(inserted.meta.changes).toBe(1);

    expect(
      await db.prepare('SELECT email FROM customers WHERE customer_id = ?').bind('ctm_1').first<string>('email'),
    ).toBe('a@b.c');
    expect(
      await db.prepare('SELECT customer_id FROM customers ORDER BY customer_id').all<{ customer_id: string }>(),
    ).toMatchObject({ results: [{ customer_id: 'ctm_1' }], success: true });
    expect(await db.prepare('SELECT customer_id FROM customers').raw<[string]>()).toEqual([['ctm_1']]);
    expect(await db.prepare('SELECT email FROM customers WHERE customer_id = ?').bind('nope').first()).toBeNull();
  });

  it('bind() returns a new statement, leaves the original untouched and maps undefined → NULL', async () => {
    const db = new FakeD1();
    const base = db.prepare('SELECT ? AS v, ? AS w');
    const bound = base.bind('x', undefined);
    expect(bound).not.toBe(base);
    expect(await bound.raw<[string, null]>()).toEqual([['x', null]]);
    // The unbound original would throw in SQLite ("column index out of range") — same as D1.
    await expect(base.raw()).rejects.toThrow();
  });

  it('batch() commits every statement', async () => {
    const db = new FakeD1();
    const out = await db.batch([
      db.prepare(insertCustomer('ctm_1')),
      db.prepare(
        "INSERT INTO subscriptions (subscription_id, customer_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      ).bind('sub_1', 'ctm_1', 'active', '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z'),
    ]);
    expect(out).toHaveLength(2);
    expect(
      await db.prepare('SELECT status FROM subscriptions WHERE subscription_id = ?').bind('sub_1').first<string>('status'),
    ).toBe('active');
  });

  it('batch() rolls back everything when one statement fails (foreign keys are enforced)', async () => {
    const db = new FakeD1();
    await expect(
      db.batch([
        db.prepare(insertCustomer('ctm_x')),
        db.prepare(
          "INSERT INTO subscriptions (subscription_id, customer_id, status) VALUES ('sub_1', 'ctm_missing', 'active')",
        ),
      ]),
    ).rejects.toThrow();
    expect(await db.prepare('SELECT COUNT(*) AS n FROM customers').first<number>('n')).toBe(0);
  });

  it('exec() runs multi-statement SQL', async () => {
    const db = new FakeD1();
    await db.exec(insertCustomer('ctm_a') + ';' + insertCustomer('ctm_b'));
    expect(await db.prepare('SELECT COUNT(*) AS n FROM customers').first<number>('n')).toBe(2);
  });
});