-- PostgreSQL's built-in PUBLIC EXECUTE grant is a global default for
-- functions created by the migration owner. A schema-level revoke cannot
-- override it. Explicit grants on existing RPCs are unaffected.
alter default privileges revoke execute on functions from public;
