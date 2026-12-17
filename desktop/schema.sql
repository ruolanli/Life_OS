CREATE TABLE IF NOT EXISTS personal_info (
  id INTEGER PRIMARY KEY CHECK (id = 1), height REAL, weight REAL, bust REAL, waist REAL, hip REAL,
  avatar TEXT DEFAULT '', notes TEXT DEFAULT '', updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS chat_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT DEFAULT '新对话',
  personality TEXT DEFAULT 'default' CHECK (personality IN ('default','golden_retriever','butler')),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS chat_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','tool')), content TEXT NOT NULL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS ledgers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT DEFAULT '',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ledger_id INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('income','expense')),
  amount REAL NOT NULL CHECK (amount > 0 AND amount <= 999999999.99 AND amount = round(amount,2)),
  category TEXT DEFAULT '其他', description TEXT DEFAULT '', date TEXT DEFAULT (date('now','localtime')),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS pomodoro_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT UNIQUE, task_name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 25, status TEXT DEFAULT 'completed' CHECK (status IN ('completed','interrupted')),
  started_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), ended_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  notes TEXT DEFAULT ''
) STRICT;
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT DEFAULT '',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL, description TEXT DEFAULT '', status TEXT DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
  progress INTEGER DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  priority TEXT DEFAULT 'medium' CHECK (priority IN ('low','medium','high')), due_date TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS task_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  content TEXT NOT NULL, progress_before INTEGER DEFAULT 0, progress_after INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS diary_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT DEFAULT '', content TEXT DEFAULT '', mood TEXT DEFAULT '',
  entry_date TEXT DEFAULT (date('now','localtime')),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS profile_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT DEFAULT '📋',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS profile_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL REFERENCES profile_sections(id) ON DELETE CASCADE,
  key TEXT NOT NULL, value TEXT DEFAULT '', updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(section_id,key)
) STRICT;
CREATE TABLE IF NOT EXISTS profile_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL REFERENCES profile_sections(id) ON DELETE CASCADE,
  content TEXT NOT NULL, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS chat_history_session_created_idx ON chat_history(session_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS transactions_ledger_date_idx ON transactions(ledger_id,date DESC);
CREATE INDEX IF NOT EXISTS tasks_project_idx ON tasks(project_id);
CREATE INDEX IF NOT EXISTS task_logs_task_created_idx ON task_logs(task_id,created_at DESC);
CREATE INDEX IF NOT EXISTS diary_entries_date_idx ON diary_entries(entry_date DESC);
CREATE INDEX IF NOT EXISTS profile_history_section_idx ON profile_history(section_id);

CREATE TABLE IF NOT EXISTS boards (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL,
  layout TEXT NOT NULL CHECK (layout IN ('single','split')), blocks TEXT NOT NULL CHECK (json_valid(blocks)),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS board_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL, fields TEXT NOT NULL CHECK (json_valid(fields)), entry_date TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS board_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL CHECK (size BETWEEN 1 AND 12582912),
  encoded TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS board_entries_block_idx ON board_entries(board_id,block_id,id);
CREATE INDEX IF NOT EXISTS board_attachments_block_idx ON board_attachments(board_id,block_id,id);

CREATE TABLE IF NOT EXISTS companion_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('persona','diary','post','song')),
  title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', artist TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL CHECK (author IN ('user','assistant')),
  active INTEGER NOT NULL DEFAULT 0 CHECK (active = 0 OR (active = 1 AND kind = 'persona')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS active_persona_idx ON companion_items(active) WHERE active = 1;
