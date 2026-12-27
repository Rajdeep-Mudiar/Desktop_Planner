CREATE TABLE IF NOT EXISTS health_metrics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  target_value REAL NOT NULL DEFAULT 1,
  color TEXT NOT NULL DEFAULT 'lavender',
  icon TEXT NOT NULL DEFAULT 'sparkles',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS health_metric_logs (
  id TEXT PRIMARY KEY,
  metric_id TEXT NOT NULL,
  log_date TEXT NOT NULL,
  value REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (metric_id) REFERENCES health_metrics(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_health_metric_logs_date ON health_metric_logs(metric_id, log_date);
