CREATE TABLE IF NOT EXISTS sync_tombstones (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

CREATE TABLE IF NOT EXISTS sync_versions (
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO sync_meta (key, value) VALUES ('applying_remote', '0');
