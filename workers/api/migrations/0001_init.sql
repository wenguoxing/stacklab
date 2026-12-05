-- StackLab purchase-record mirror (Cloudflare D1).
-- Applied with: npx wrangler d1 migrations apply stacklab-db --remote
-- Timestamps are ISO-8601 TEXT so lexical order == chronological order, which the
-- out-of-order guard (WHERE excluded.updated_at >= <table>.updated_at) relies on.
CREATE TABLE customers (
  customer_id TEXT PRIMARY KEY,
  email       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);
CREATE TABLE subscriptions (
  subscription_id         TEXT PRIMARY KEY,
  customer_id             TEXT NOT NULL REFERENCES customers(customer_id),
  status                  TEXT NOT NULL,
  price_id                TEXT NOT NULL DEFAULT '',
  product_id              TEXT NOT NULL DEFAULT '',
  scheduled_change_action TEXT,
  scheduled_change_at     TEXT,
  currency_code           TEXT NOT NULL DEFAULT '',
  created_at              TEXT NOT NULL DEFAULT '',
  updated_at              TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_subscriptions_customer ON subscriptions(customer_id);
CREATE TABLE transactions (
  transaction_id TEXT PRIMARY KEY,
  customer_id    TEXT NOT NULL REFERENCES customers(customer_id),
  status         TEXT NOT NULL,
  origin         TEXT NOT NULL DEFAULT '',
  grand_total    TEXT,
  currency_code  TEXT NOT NULL DEFAULT '',
  invoice_id     TEXT,
  invoice_number TEXT,
  subscription_id TEXT,
  created_at     TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_transactions_customer     ON transactions(customer_id);
CREATE INDEX idx_transactions_subscription ON transactions(subscription_id);
