# A database user of its own for Claude

Type: change
Mockup: none, only text in the terminal and in the skill changes

**What is wrong today:** Claude opens the database with whatever login it finds, usually the app's own, which can change and delete everything. The check then only has the text of the command to go by. A login that can't write is a real wall; a check that reads text is not.

## Rules

1. Claude uses one database user, always called `ai_agent`. On the live database it can only read. On a test database it can read, add, change and delete rows.
2. Before Claude first opens a database, it asks whether `ai_agent` exists. If not, it stops, gives the person the commands to create it, and waits. The person runs them and types the password; it never goes into the chat.
3. The addresses go in the settings file as `AI_LIVE_DATABASE_URL` and `AI_TEST_DATABASE_URL`. Any setting whose name starts with `AI_` and ends in `URL` counts.
4. After it is created, Claude checks that the live one really can't write, by reading its permissions, not by trying to write.
5. The hook refuses a command that opens Postgres, MySQL, MariaDB, MongoDB or SQL Server when it can't see that the user is `ai_agent`: another name, no name, or a setting such as `$DATABASE_URL`. This also holds for reading, for backups, through `ssh` or `docker exec`, in short code typed into the command, and in shell scripts and SQL files on this computer that the command runs.
6. A name from a hosted service such as `ai_agent.myproject` counts as `ai_agent`. `ai_agent2` does not.
7. Free as before: a database plainly on this computer, SQLite, Redis, D1, text that only mentions a tool (`git commit -m`, `grep`, writing a note), and `--version` or `--help`.
8. The older rules stay: a change to a database that may be live still asks, and big deletes are still refused.
9. Changes to the live database are now run by the person, in their own terminal, with the exact command from Claude, because `ai_agent` can't make them. The steps before it (what it affects, backup, their yes) stay.

## What it touches

- new `scripts/ai-user.js`, called from `database.js`
- `check.js`: the list of commands it stops when the check itself fails
- `SKILL.md`, `reference/database.md`, `reference/glossary.md`, README, version 0.3.0
- existing database tests use `$DATABASE_URL`, which is now refused: they move to `$AI_LIVE_DATABASE_URL`

Not touched: the commit check, the installer (it copies the whole skill folder).

- `database.js`: a search in front of another command in quotes (`ssh me "grep a"; psql ...`) hid that command from the older checks too; fixed in one shared place

## Not covered

It can't see inside programs the command starts (`node scripts/report.js`), scripts on another computer, or which login a database tool connected to Claude uses. Migration tools read the app's own login from a settings file; those keep the box that asks. The skill text covers these.

## Create, read, update, delete

The check stores nothing. For the user itself: create = the commands in `database.md`; read = the permission check; update = new password by the person; delete = `DROP OWNED BY ai_agent; DROP ROLE ai_agent;` in `database.md`.

## Breaking tests

Another name beside the right one, a name that only starts the same, the name only in the query text, the name as a setting, a switch of user inside psql, a script written and run in one command, the app's address copied into an `AI_` setting, very long text, odd input.

## Implementation plan

- [x] Failing tests
- [x] `ai-user.js`, and the call in `database.js`
- [x] Skill text, README, version
- [x] Try the setup commands on a throwaway Postgres
- [x] All tests, simplify, security check
