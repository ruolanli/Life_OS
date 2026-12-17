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

