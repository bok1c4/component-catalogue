-- Local passwords for a local database. Three separate logins:
--   postgres      owns the tables and runs migrations, never used by the app
--   app_user      used for catalogue data; Row Level Security applies to it
--   auth_service  used by Better Auth; sees only the "auth" schema
CREATE ROLE app_user LOGIN PASSWORD 'app_user' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE ROLE auth_service LOGIN PASSWORD 'auth_service' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
