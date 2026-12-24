# Changing a live database

A live (production) database holds real people's data. There is no undo button. If you can't tell whether a database is live, treat it as live.

Reading is fine. Before anything that adds, changes or deletes, do these steps in order, every time. A yes covers that one change only.

1. **Use a copy if there is one.** Try the change on a test database first.
2. **Say what it would affect**, in plain words:
   - which database and tables, and how many rows. Count them first with the same condition: `SELECT count(*) FROM orders WHERE ...`
   - rows in other tables that go or change with them (linked rows, "on delete cascade", triggers);
   - what people using the app would notice, and whether the app must be updated before or after;
   - for a migration (a file that changes the tables): read it, and list every line that deletes, empties, renames or changes the type of something.
3. **Ask about a backup** when existing data is deleted or changed, or tables change: "Do you want me to make a backup first? I suggest yes." If they say no, say once what could not be undone, then respect it.
4. **If yes, make the backup and check it** before going on. If it fails, stop.
5. **Ask for their yes** to the change itself. **Their yes.** A yes to the backup is not a yes to the change.
6. **Run it, then report** how many rows really changed. If the number is not what you said, stop and tell them. In SQL, put the change between `BEGIN;` and `COMMIT;`, so a wrong count can be taken back with `ROLLBACK;`.

## Deleting

- **Never delete more than 1,000 rows**, linked rows included. Not in parts, not in a loop, not from a script, not through the app's own code.
- For 1,000 or fewer, name the rows so the number is visible: `DELETE FROM orders WHERE id IN (SELECT id FROM orders WHERE ... LIMIT 1000)`.
- Never empty or remove a table (`TRUNCATE`, `DROP TABLE`), and never reset a live database.
- If more must go, make the backup if they want one, then give them the exact command and let them run it in their own terminal window.

## Backups

| Database | Make it | Check it |
|---|---|---|
| Postgres | `pg_dump "$DATABASE_URL" -Fc -f <file>` | `pg_restore --list <file>` shows the tables |
| MySQL, MariaDB | `mysqldump --single-transaction --result-file=<file> <database>` | the last line says "Dump completed" |
| SQLite | `sqlite3 app.db ".backup '<file>'"` | `sqlite3 <file> "PRAGMA integrity_check"` says ok |
| MongoDB | `mongodump --uri="$MONGO_URL" --archive=<file> --gzip` | `mongorestore --archive=<file> --gzip --dryRun` |
| Hosted (Supabase, Neon and others) | the provider's own backup or snapshot, if the plan has it | it is listed with today's date |

- Put the date in the file name and save it outside the project folder. It holds real people's data: never commit it, never upload it, and tell them where it is so they can delete it later.
- Never type a password into the command or the chat. Use the setting that already holds it.
- Say how big it is likely to be first. A large one can take long and slow the app down.

## The database check

When a command would change a database that is not plainly on this computer, Claude Code shows the person a box to allow or refuse it. A delete that does not show it stays within 1,000 rows is refused. The box is for the person: tell them what is coming before you run the command.

It only sees the text of commands. It can't see what a script, the app or a migration file does, so these steps are yours to follow there too. Never use one of those to get past it.
