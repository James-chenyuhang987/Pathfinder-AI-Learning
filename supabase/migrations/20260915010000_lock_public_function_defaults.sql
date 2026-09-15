-- Keep newly created public-schema functions private by default.
-- PostgreSQL grants EXECUTE to PUBLIC unless default privileges are revoked;
-- anon/authenticated revokes alone do not cover that implicit role.
alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;
