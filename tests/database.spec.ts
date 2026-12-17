import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from '@playwright/test'

const sql = (name: string) => readFileSync(`supabase/${name}.sql`, 'utf8')
const owner = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'

test('Postgres initializes twice, migrates legacy permissions and protects data and chat updates', async () => {
  const db = new PGlite()
  try {
    // Model only the roles and identity surface supplied by Supabase Auth.
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      INSERT INTO auth.users VALUES ('${owner}'), ('${other}');
    `)
    await db.exec(sql('schema'))
    await db.exec(sql('schema'))
    expect((await db.query('SELECT name FROM profile_sections ORDER BY id')).rows).toEqual([
      { name: '身材数据' }, { name: '基本信息' },
    ])
    await db.exec(`
      GRANT SELECT ON diary_entries TO anon;
      CREATE POLICY legacy_open ON diary_entries USING (true) WITH CHECK (true);
      INSERT INTO diary_entries (content) VALUES ('existing entry');
    `)
    await db.exec(sql('security'))
    await db.exec(sql('chat-mutations'))
    await db.exec('SET ROLE anon')
    await expect(db.query('SELECT * FROM diary_entries')).rejects.toThrow('permission denied')
    await db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${owner}'`)
    expect((await db.query('SELECT is_workspace_owner() AS allowed')).rows).toEqual([{ allowed: false }])
    await db.exec(`RESET ROLE; INSERT INTO workspace_owner (user_id) VALUES ('${owner}'); SET ROLE authenticated; SET request.jwt.claim.sub = '${other}'`)
    expect((await db.query('SELECT * FROM diary_entries')).rows).toEqual([])
    await expect(db.query("INSERT INTO diary_entries (content) VALUES ('blocked')")).rejects.toThrow('row-level security')
    await expect(db.query("SELECT * FROM replace_chat_turn(1, 1, 'edit', 'reply')")).rejects.toThrow('Invalid chat operation')
    await db.exec(`SET request.jwt.claim.sub = '${owner}'`)
    expect((await db.query('SELECT content FROM diary_entries')).rows).toEqual([{ content: 'existing entry' }])
    await db.exec(`
      INSERT INTO pomodoro_sessions (client_id, task_name) VALUES ('stable-id', 'read');
      INSERT INTO pomodoro_sessions (client_id, task_name) VALUES ('stable-id', 'read again')
        ON CONFLICT (client_id) DO UPDATE SET task_name = excluded.task_name;
      INSERT INTO chat_sessions (title) VALUES ('test'), ('other session');
      INSERT INTO chat_history (session_id, role, content) VALUES
        (1, 'user', 'original'), (1, 'assistant', 'original reply'), (2, 'user', 'separate session');
    `)
    expect((await db.query('SELECT task_name FROM pomodoro_sessions')).rows).toEqual([{ task_name: 'read again' }])
    await expect(db.query("SELECT * FROM replace_chat_turn(1, 1, 'edit', '')")).rejects.toThrow('Invalid chat operation')
    expect((await db.query('SELECT content FROM chat_history WHERE session_id = 1 ORDER BY id')).rows).toEqual([{ content: 'original' }, { content: 'original reply' }])
    await db.query("SELECT * FROM replace_chat_turn(1, 1, 'edit', 'new reply')")
    expect((await db.query('SELECT content FROM chat_history ORDER BY session_id, id')).rows).toEqual([
      { content: 'edit' }, { content: 'new reply' }, { content: 'separate session' },
    ])
  } finally {
    await db.close()
  }
})
