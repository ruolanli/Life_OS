-- Life_OS database schema for Supabase

-- ============================================
-- 个人信息表
-- ============================================
CREATE TABLE IF NOT EXISTS personal_info (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  height REAL,
  weight REAL,
  bust REAL,
  waist REAL,
  hip REAL,
  avatar TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO personal_info (id) VALUES (1) ON CONFLICT DO NOTHING;

-- ============================================
-- 聊天会话 + 记录
-- ============================================
CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGSERIAL PRIMARY KEY,
  title TEXT DEFAULT '新对话',
  personality TEXT DEFAULT 'default' CHECK (personality IN ('default', 'golden_retriever', 'butler')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_history (
  id BIGSERIAL PRIMARY KEY,
  session_id BIGINT REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
-- 如果 chat_history 表已存在但没有 session_id 列，补上
DO $$ BEGIN
  ALTER TABLE chat_history ADD COLUMN session_id BIGINT REFERENCES chat_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
-- 如果 chat_sessions 表已存在但没有 personality 列，补上
DO $$ BEGIN
  ALTER TABLE chat_sessions ADD COLUMN personality TEXT DEFAULT 'default' CHECK (personality IN ('default', 'golden_retriever', 'butler'));
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- ============================================
-- 账本 + 交易
-- ============================================
CREATE TABLE IF NOT EXISTS ledgers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id BIGSERIAL PRIMARY KEY,
  ledger_id BIGINT REFERENCES ledgers(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount NUMERIC(14,2) NOT NULL,
  category TEXT DEFAULT '其他',
  description TEXT DEFAULT '',
  date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 番茄钟
-- ============================================
CREATE TABLE IF NOT EXISTS pomodoro_sessions (
  id BIGSERIAL PRIMARY KEY,
  task_name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 25,
  status TEXT DEFAULT 'completed' CHECK (status IN ('completed', 'interrupted')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ DEFAULT NOW(),
  notes TEXT DEFAULT ''
);

-- ============================================
-- 项目 + 任务 + 日志
-- ============================================
CREATE TABLE IF NOT EXISTS projects (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasks (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_logs (
  id BIGSERIAL PRIMARY KEY,
  task_id BIGINT REFERENCES tasks(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  progress_before INTEGER DEFAULT 0,
  progress_after INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 日记
-- ============================================
CREATE TABLE IF NOT EXISTS diary_entries (
  id BIGSERIAL PRIMARY KEY,
  title TEXT DEFAULT '',
  content TEXT DEFAULT '',
  mood TEXT DEFAULT '',
  entry_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 动态个人信息板块（AI 可创建和管理）
-- ============================================
CREATE TABLE IF NOT EXISTS profile_sections (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT DEFAULT '📋',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profile_fields (
  id BIGSERIAL PRIMARY KEY,
  section_id BIGINT REFERENCES profile_sections(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(section_id, key)
);

CREATE TABLE IF NOT EXISTS profile_history (
  id BIGSERIAL PRIMARY KEY,
  section_id BIGINT REFERENCES profile_sections(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 预置"身材数据"板块
INSERT INTO profile_sections (id, name, icon) VALUES (1, '身材数据', '📊') ON CONFLICT DO NOTHING;
-- Explicit IDs do not advance a sequence. Sync before the generated-ID seed.
SELECT setval('profile_sections_id_seq', GREATEST((SELECT MAX(id) FROM profile_sections), (SELECT last_value FROM profile_sections_id_seq)));
-- 预置"基本信息"板块
INSERT INTO profile_sections (name, icon) SELECT '基本信息', '👤' WHERE NOT EXISTS (SELECT 1 FROM profile_sections WHERE name = '基本信息');

-- ============================================
-- 私人空间权限策略
-- Single-owner workspace: run after schema.sql, also safe for an existing database.
-- Existing records are preserved. Add the owner's Auth UUID from the SQL editor.
BEGIN;
CREATE TABLE IF NOT EXISTS public.workspace_owner (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.workspace_owner ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_owner FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_workspace_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.workspace_owner WHERE user_id = (SELECT auth.uid())); $$;
REVOKE ALL ON FUNCTION public.is_workspace_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_owner() TO authenticated;

DO $$
DECLARE table_name text; policy_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'personal_info','chat_sessions','chat_history','ledgers','transactions',
    'pomodoro_sessions','projects','tasks','task_logs','diary_entries',
    'profile_sections','profile_fields','profile_history'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    -- Remove the legacy permissive policies: permissive policies combine with OR.
    FOR policy_name IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = table_name LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', policy_name, table_name);
    END LOOP;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', table_name);
    EXECUTE format('CREATE POLICY owner_only ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_workspace_owner())) WITH CHECK ((SELECT public.is_workspace_owner()))', table_name);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

CREATE INDEX IF NOT EXISTS chat_history_session_created_idx ON public.chat_history(session_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS transactions_ledger_date_idx ON public.transactions(ledger_id, date DESC);
CREATE INDEX IF NOT EXISTS tasks_project_idx ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS task_logs_task_created_idx ON public.task_logs(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS diary_entries_date_idx ON public.diary_entries(entry_date DESC);

-- No destructive conversion of existing finance values; constrain new writes.
DO $$ BEGIN
  ALTER TABLE public.transactions ADD CONSTRAINT transaction_positive_amount CHECK (amount > 0 AND amount < 'Infinity'::real) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
COMMIT;

-- Run separately after creating an Auth user (replace with that user's UUID):
-- INSERT INTO public.workspace_owner (id, user_id) VALUES (1, 'YOUR_AUTH_USER_UUID')
-- ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id;


ALTER TABLE public.pomodoro_sessions ADD COLUMN IF NOT EXISTS client_id text UNIQUE;

-- Run after schema.sql. SECURITY INVOKER preserves the table's owner-only RLS.
CREATE OR REPLACE FUNCTION public.replace_chat_turn(
  p_session_id bigint, p_message_id bigint, p_content text, p_reply text
)
RETURNS SETOF public.chat_history
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_workspace_owner() OR length(trim(p_content)) = 0 OR length(trim(p_reply)) = 0 THEN
    RAISE EXCEPTION 'Invalid chat operation';
  END IF;
  PERFORM id FROM public.chat_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chat session unavailable'; END IF;
  PERFORM id FROM public.chat_history
    WHERE id = p_message_id AND session_id = p_session_id AND role = 'user' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chat message unavailable'; END IF;
  UPDATE public.chat_history SET content = p_content WHERE id = p_message_id;
  DELETE FROM public.chat_history WHERE session_id = p_session_id AND id > p_message_id;
  RETURN QUERY INSERT INTO public.chat_history (session_id, role, content)
    VALUES (p_session_id, 'assistant', p_reply) RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_chat_turn(bigint, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_chat_turn(bigint, bigint, text, text) TO authenticated;

