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
