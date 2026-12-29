# Changing a live database

A live (production) database holds real people's data. There is no undo button. If you can't tell whether a database is live, treat it as live.

## A database user of your own

A database user is a login with its own list of what it may do. Yours is always called `ai_agent`:

| Database | `ai_agent` may |
|---|---|
| Live (production) | read, nothing else |
| Test | read, add, change and delete rows |

Tell the person why, in one line: "If I make a mistake, the database itself stops me."

Do this before you open a database for the first time, also when you only want to read:

1. Ask: "Does your database have a separate user for me, called `ai_agent`?" If they don't know, say how to look: in Postgres, `\du` in `psql` or `SELECT rolname FROM pg_roles;` in the provider's SQL page.
2. **If not, stop.** Fill in the names below, give them the commands for the live database and for the test database, and wait. They run them, as the database's owner, in the provider's SQL page or their own terminal window. Don't run them yourself with the app's login.
3. They make up a long password for each. **The password never goes into the chat.** They put the full address in the project's settings file (often `.env.local`, which must be in `.gitignore`):
   ```
   AI_LIVE_DATABASE_URL=postgresql://ai_agent:<password>@<address>/<database>
   AI_TEST_DATABASE_URL=postgresql://ai_agent:<password>@<address>/<test database>
   ```
   Don't open or print that file.
4. Load it and check who you are and what you may do, by looking, not by trying to change something:
   ```
   set -a; . ./.env.local; set +a
   psql "$AI_LIVE_DATABASE_URL" -c "SELECT current_user, count(*) FILTER (WHERE has_table_privilege(c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')) AS tables_i_can_change, count(*) AS tables FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema')"
   ```
   On the live database `tables_i_can_change` must be 0. If it is not, tell the person and don't use it.
5. From then on, use only this user. If it is refused something, don't look for a login that is allowed: say what you need and why.

**Before they run it, tell them:** what you read is sent to the AI company that runs you. If some tables hold passwords, sign-in tokens, health or payment data, leave them out with the `REVOKE` line.

### Postgres, live (also Supabase, Neon and other hosted Postgres)

`app` is the database, `app_owner` the user that creates the app's tables. Repeat the lines with `public` for every other schema the app uses.

```sql
CREATE ROLE ai_agent LOGIN PASSWORD 'a-long-password-you-make-up';
ALTER ROLE ai_agent IN DATABASE app SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE app TO ai_agent;
GRANT USAGE ON SCHEMA public TO ai_agent;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ai_agent;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ai_agent;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT ON TABLES TO ai_agent;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT ON SEQUENCES TO ai_agent;
-- leave out tables you don't want read:
REVOKE SELECT ON public.sessions FROM ai_agent;
```

On Postgres 14 or older, everybody may create tables in `public`. `REVOKE CREATE ON SCHEMA public FROM PUBLIC;` stops that; check first that the app's own user doesn't rely on it.

If the app uses row level security (rules about which rows a user sees), `ai_agent` may see no rows. That is the rule working. Ask them before changing it.

### Postgres, test

`CREATE ROLE` is only needed if the test database is on another server.

```sql
CREATE ROLE ai_agent LOGIN PASSWORD 'another-long-password';
GRANT CONNECT ON DATABASE app_test TO ai_agent;
GRANT USAGE ON SCHEMA public TO ai_agent;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ai_agent;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ai_agent;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ai_agent;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ai_agent;
```

Never use `GRANT pg_write_all_data`: it counts for every database on that server, the live one too.

### MySQL and MariaDB

```sql
CREATE USER 'ai_agent'@'%' IDENTIFIED BY 'a-long-password-you-make-up';
GRANT SELECT, SHOW VIEW ON app.* TO 'ai_agent'@'%';                       -- live
GRANT SELECT, INSERT, UPDATE, DELETE ON app_test.* TO 'ai_agent'@'%';     -- test
```

Check with `SHOW GRANTS;`.

### MongoDB

On Atlas: Database Access, add a user `ai_agent`, with the built-in role "read" on the live database and "readWrite" on the test one. On your own server, in `mongosh`:

```js
db.getSiblingDB('app').createUser({ user: 'ai_agent', pwd: passwordPrompt(), roles: [{ role: 'read', db: 'app' }] })
```

### Others

SQLite files and Cloudflare D1 have no users: work on a copy, and for the live one follow the steps below with extra care. For a database tool connected to Claude (MCP), have them connect it with `ai_agent`'s address, or switch on its read-only setting.

### New password, or removing the user (Postgres)

`ALTER ROLE ai_agent PASSWORD 'new-password';` To remove it, run `DROP OWNED BY ai_agent;` in every database it was used in, then `DROP ROLE ai_agent;` once.

## Before any change to live data

Do these steps in order, every time. A yes covers that one change only.

1. **Use a copy if there is one.** Try the change on a test database first.
2. **Say what it would affect**, in plain words:
   - which database and tables, and how many rows. Count them first with the same condition: `SELECT count(*) FROM orders WHERE ...`
   - rows in other tables that go or change with them (linked rows, "on delete cascade", triggers);
   - what people using the app would notice, and whether the app must be updated before or after;
   - for a migration (a file that changes the tables): read it, and list every line that deletes, empties, renames or changes the type of something.
3. **Ask about a backup** when existing data is deleted or changed, or tables change: "Do you want me to make a backup first? I suggest yes." If they say no, say once what could not be undone, then respect it.
4. **If yes, make the backup and check it** before going on. If it fails, stop.
5. **Ask for their yes** to the change itself. **Their yes.** A yes to the backup is not a yes to the change.
6. **Give them the exact command to run** in their own terminal window or the provider's SQL page, because `ai_agent` can't change live data. In SQL, start with `BEGIN;` and let them read the number of rows first: `COMMIT;` if it is the number you said, `ROLLBACK;` if not. The same goes for a migration.
7. **Check the result** by reading it as `ai_agent`, and report how many rows really changed.

## Deleting

- **Never delete more than 1,000 rows**, linked rows included. Not in parts, not in a loop, not from a script, not through the app's own code.
- For 1,000 or fewer, name the rows so the number is visible: `DELETE FROM orders WHERE id IN (SELECT id FROM orders WHERE ... LIMIT 1000)`.
- Never empty or remove a table (`TRUNCATE`, `DROP TABLE`), and never reset a live database.
- If more must go, make the backup if they want one, then give them the exact command and let them run it in their own terminal window.

## Backups

| Database | Make it | Check it |
|---|---|---|
| Postgres | `pg_dump "$AI_LIVE_DATABASE_URL" -Fc -f <file>` | `pg_restore --list <file>` shows the tables |
| MySQL, MariaDB | `mysqldump -u ai_agent -p --single-transaction --no-tablespaces --result-file=<file> <database>` | the last line says "Dump completed" |
| SQLite | `sqlite3 app.db ".backup '<file>'"` | `sqlite3 <file> "PRAGMA integrity_check"` says ok |
| MongoDB | `mongodump --uri="$AI_LIVE_MONGO_URL" --archive=<file> --gzip` | `mongorestore --archive=<file> --gzip --dryRun` |
| Hosted (Supabase, Neon and others) | the provider's own backup or snapshot, if the plan has it | it is listed with today's date |

- `ai_agent` can only back up what it can read. If a table is left out for it, or the backup is refused, the person makes it with their own login.
- Put the date in the file name and save it outside the project folder. It holds real people's data: never commit it, never upload it, and tell them where it is so they can delete it later.
- Never type a password into the command or the chat. Use the setting that already holds it.
- Say how big it is likely to be first. A large one can take long and slow the app down.

## The database check

A command that opens Postgres, MySQL, MariaDB, MongoDB or SQL Server is refused when the check can't see that the user is `ai_agent`, also when it only reads. It accepts `-U ai_agent`, `-u ai_agent`, an address with `ai_agent` in it, and settings named `AI_..._URL`. Databases plainly on this computer are left alone.

When a command would change a database that is not plainly on this computer, Claude Code shows the person a box to allow or refuse it. A delete that does not show it stays within 1,000 rows is refused. The box is for the person: tell them what is coming before you run the command.

It only sees the text of commands. It can't see what a script, the app or a migration file does, so these steps are yours to follow there too. Never use one of those to get past it.
