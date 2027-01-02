CREATE TABLE IF NOT EXISTS memberships (
  uid TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  trial_start_at TEXT NOT NULL,
  trial_end_at TEXT NOT NULL,
  subscription_status TEXT NOT NULL DEFAULT 'none',
  subscription_expiry_at TEXT,
  schema_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_memberships_subscription
ON memberships(subscription_status);
