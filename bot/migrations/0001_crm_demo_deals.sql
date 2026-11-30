CREATE TABLE IF NOT EXISTS crm_demo_deals (
  request_key TEXT PRIMARY KEY,
  deal_id INTEGER,
  stage_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
