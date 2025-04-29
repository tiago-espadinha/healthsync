-- Apply once to an existing HealthSync database, after the earlier migrations.
-- schema.sql ends with the same statements for fresh setups; a test compares the two.

-- Removes the caller's sign-in, and with it every row of theirs: each table refers to
-- auth.users with ON DELETE CASCADE. It runs with its owner's rights, because nobody may
-- delete from auth.users themselves, so it takes no argument that could name someone else.
CREATE FUNCTION delete_account()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM auth.users WHERE id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION delete_account FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION delete_account TO authenticated;
