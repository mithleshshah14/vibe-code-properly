// Only text goes in and a decision comes out. No database is ever contacted.
'use strict'
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const SCRIPTS = path.join(__dirname, '..', 'skills', 'vibe-code-properly', 'scripts')
const { database, mostRows } = require(path.join(SCRIPTS, 'database.js'))
const LIVE = 'psql "$AI_LIVE_DATABASE_URL"'
const run = (command, more) => {
  const answer = database({ tool_name: 'Bash', tool_input: { command }, ...more })
  assert.doesNotMatch(answer?.reason ?? '', /its own database user/, `refused for the login, which hides the rule under test: ${command}`)
  return answer?.decision ?? 'free'
}
const all = (expected, commands, more) => { for (const c of commands) assert.equal(run(c, more), expected, c) }

test('reading, other commands and text that only mentions a database are free', () => all('free', [
  'npm test', 'ls -la', 'git commit -m "delete from cart, then truncate table"', 'grep -rn "prisma migrate deploy" .', 'npm install pg mysql2',
  `${LIVE} -c "select * from users where id = 5"`, 'docker exec -i db psql -U ai_agent -c "select count(*) from orders"', 'pg_dump "$AI_LIVE_DATABASE_URL" -Fc -f backup.dump', 'pg_restore --list backup.dump',
  'npx prisma generate', 'npm run db:generate', 'python -c "a=[1]; a.remove(1); d={}; d.update(x=1)"', 'node -e "new Set().delete(1); arr.save()"',
]))

test('a database that is plainly on this computer is free', () => all('free', [
  'psql -h localhost -c "delete from users"', 'psql postgres://me:pw@127.0.0.1:5432/app -c "drop table x"', 'sqlite3 dev.db "delete from users"',
  'DATABASE_URL=postgresql://me@localhost/app npx prisma migrate reset', 'wrangler d1 execute app --local --command "delete from users"',
]))

test('any change to a database that may be live asks the person', () => {
  all('ask', [
    `${LIVE} -c "insert into plans values (1)"`, `${LIVE} -c "UPDATE users SET plan = 'pro'"`, `${LIVE} -c "alter table users drop column phone"`,
    `${LIVE} -c "create index i on users (email)"`, `${LIVE} -c "grant all on users to web"`, 'psql -U ai_agent -c "update users set a = 1"',
    'npx prisma migrate deploy', 'npx drizzle-kit push', 'supabase db push', 'npm run db:migrate', 'python manage.py migrate', 'pg_restore -d "$DATABASE_URL" backup.dump',
    'mongosh "$AI_LIVE_MONGO_URL" --eval "db.users.updateMany({}, {})"', 'redis-cli -u "$REDIS_URL" set a 1',
    `node -e "require('pg'); q('insert into a values (1)')"`, 'ssh me@server psql -U ai_agent app -c "update a set b = 1"',
    'wrangler d1 execute app --remote --command "insert into a values (1)"', 'psql "service=prod user=ai_agent" -c "insert into a values (1)"',
    `${LIVE} -c "call wipe()"`, `${LIVE} -c "do $$ begin perform 1; end $$"`, `${LIVE} -c "select setval('s', 5)"`, `${LIVE} -c "comment on table a is 'x'"`,
  ])
  const { reason } = database({ tool_name: 'Bash', tool_input: { command: `${LIVE} -c "delete from a where id in (1, 2)"` } })
  assert.match(reason, /LIVE database[\s\S]*at most 2 rows, plus any rows linked[\s\S]*backup/)
})

test('when Claude Code is set not to ask, a change is refused instead', () => {
  for (const permission_mode of ['bypassPermissions', 'dontAsk']) all('deny', [`${LIVE} -c "insert into a values (1)"`], { permission_mode })
  for (const permission_mode of ['default', 'auto', 'acceptEdits', 'plan']) all('ask', [`${LIVE} -c "insert into a values (1)"`], { permission_mode })
})

test('deletes: 1,000 rows or fewer asks, anything else is refused', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => i + 1).join(',')
  all('ask', [
    `${LIVE} -c "delete from a where id = 5"`, `${LIVE} -c "delete from a where id = 'ab-12' and old"`, `${LIVE} -c "delete from a where id in (${ids(1000)})"`,
    `${LIVE} -c "DELETE FROM a WHERE id IN (SELECT id FROM a WHERE x = 1 OR y = 2 ORDER BY id LIMIT 1000)"`, 'mysql -h db.example.com -u ai_agent -e "delete from a where old = 1 limit 1000"',
    `${LIVE} <<'SQL'\n-- one test row\nDELETE FROM a WHERE id = 5; -- done\nSQL`,
  ])
  all('deny', [`${LIVE} -c "delete from a where id in (${ids(1001)})"`, `${LIVE} -c "DELETE FROM a WHERE id IN (SELECT id FROM a LIMIT 1001)"`, 'mysql -h db.example.com -u ai_agent -e "delete from a limit 5000"'])
})

for (const [what, sql] of [
  ['no condition', 'delete from a'],
  ['a condition that may match anything', 'delete from a where created < now()'],
  ['id = id', 'delete from a where id = id'],
  ['one id or everything', 'delete from a where id = 5 or 1 = 1'],
  ['the limit sits on another table', 'delete from a where user_id in (select id from users limit 1)'],
  ['ids from another table', 'delete from a where id in (select id from b limit 5)'],
  ['a column that is not unique', 'delete from a where status in (select status from a limit 1)'],
  ['the limit is only a comment', 'delete from a -- limit 5'],
  ['a comment in the middle', 'delete /* x */ from a'],
  ['line breaks and capitals', 'DeLeTe\n  FROM a'],
  ['hidden behind a fake comment', "select '-- '; delete from a"],
  ['two deletes that add up', 'delete from a where id in (select id from a limit 600); delete from b where id in (select id from b limit 600)'],
  ['an OR written as ||', 'delete from a where id = 5 || 1 = 1'],
  ['the limit is only text', "delete from a where name = 'no limit 5'"],
  ['anything but one id', 'delete from a where not id = 5'], ['every other id', 'delete from a where id != 5'],
  ['joined to another table', 'delete from a using b where a.id = b.id'],
  ['inside a WITH', 'with x as (delete from a returning *) select count(*) from x'],
  ['truncate', 'truncate a'], ['drop table', 'drop table if exists a'], ['drop database', 'DROP DATABASE app'],
]) test(`break: ${what}`, () => all('deny', [`${LIVE} -c "${sql}"`]))

test('break: loops, wipes and other tools', () => all('deny', [
  `for i in 1 2 3; do ${LIVE} -c "delete from a where id in (select id from a limit 1000)"; done`, `while true; do ${LIVE} -c "delete from a where id = 1"; done`,
  'mongosh "$AI_LIVE_MONGO_URL" --eval "db.users.deleteMany({})"', 'mongosh "$AI_LIVE_MONGO_URL" --eval "db.dropDatabase()"', 'redis-cli -u "$REDIS_URL" FLUSHALL', 'dropdb app',
  'npx prisma migrate reset --force', 'npx prisma db push --accept-data-loss', 'supabase db reset --linked', 'rails db:drop', 'php artisan migrate:fresh',
  'psql.exe $env:AI_LIVE_DATABASE_URL -c "delete from a"', 'psql -hdb.example.com -U ai_agent -c "delete from a"', 'npx prisma db execute --stdin <<< "delete from a"',
  `python3 - <<'PY'\nimport psycopg2\ncur.execute("DELETE FROM users")\nPY`,
  `node -e "require('pg'); q('delete from users')"`, `node -e "prisma.user.deleteMany()"`, `echo "delete from users" | ${LIVE}`,
]))

test('break: a local address beside a live one does not hide the live one', () => {
  all('deny', [`psql -h localhost -c "select 1" && ${LIVE} -c "delete from a"`, 'ssh me@server psql -h localhost -U ai_agent -c "drop table a"', 'psql -h localhost.example.com -U ai_agent -c "drop table a"', 'psql postgres://ai_agent:localhost@db.example.com/a -c "drop table a"'])
  all('ask', ['psql -h localhost -c "select 1" && npx prisma migrate deploy'])
})

test('break: a search in front of a delete does not hide it', () => all('deny', [
  `ssh me@server "cd app; grep a b"; npx prisma migrate reset; echo "done"`, `ssh me@server "cd app; git log"; ${LIVE} -c "delete from a"; echo "done"`,
]))

test('SQL files are read; one that cannot be read asks', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-db-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  fs.writeFileSync(path.join(cwd, 'bad one.sql'), 'begin;\ndelete from a;\ncommit;')
  fs.writeFileSync(path.join(cwd, 'read.sql'), 'select 1;')
  all('deny', [`${LIVE} -f "bad one.sql"`, `${LIVE} < 'bad one.sql'`, `cat "bad one.sql" | ${LIVE}`], { cwd })
  all('free', [`${LIVE} -f read.sql`], { cwd })
  all('ask', [`${LIVE} -f missing.sql`, `${LIVE} -c "$SQL"`, `node make-sql.js | ${LIVE}`], { cwd })
})

test('database tools connected to Claude are checked too', () => {
  const mcp = (tool_name, tool_input) => database({ tool_name, tool_input })?.decision ?? 'free'
  assert.equal(mcp('mcp__supabase__execute_sql', { query: 'select 1' }), 'free')
  assert.equal(mcp('mcp__supabase__list_tables', {}), 'free')
  assert.equal(mcp('mcp__supabase__execute_sql', { query: 'update a set b = 1' }), 'ask')
  assert.equal(mcp('mcp__supabase__apply_migration', { name: 'x', query: 'comment on table a is null' }), 'ask')
  assert.equal(mcp('mcp__supabase__execute_sql', { query: 'delete from a' }), 'deny')
  assert.equal(mcp('mcp__mongodb__delete-many', { filter: {} }), 'deny')
  assert.equal(mcp('mcp__docs__create_page', { text: 'delete from a' }), 'free')
})

test('break: odd input and very long text neither crash nor hang', () => {
  for (const input of [{}, { tool_name: 'Bash' }, { tool_name: 'Bash', tool_input: { command: null } }, { tool_name: 5, tool_input: 'x' }, { tool_name: 'mcp__sql__query', tool_input: null }]) assert.equal(database(input), null)
  const start = Date.now()
  all('deny', [`${LIVE} -c "delete from a where ${'x '.repeat(50_000)}"`, `${LIVE} -c "${'delete from a where id = 1; '.repeat(2000)}"`])
  assert.ok(Date.now() - start < 5000, `took ${Date.now() - start} ms`)
  assert.equal(mostRows('delete from a where id = 1'), 1)
})

test('as a hook: asks, refuses, or says nothing', () => {
  const hook = (command) => spawnSync(process.execPath, [path.join(SCRIPTS, 'check.js')], { cwd: os.tmpdir(), encoding: 'utf8', input: JSON.stringify({ cwd: os.tmpdir(), tool_name: 'Bash', tool_input: { command } }) })
  const asks = hook(`${LIVE} -c "insert into a values (1)"`)
  assert.equal(asks.status, 0)
  assert.equal(JSON.parse(asks.stdout).hookSpecificOutput.permissionDecision, 'ask')
  const refused = hook(`${LIVE} -c "delete from a"`)
  assert.equal(refused.status, 2)
  assert.match(refused.stderr, /never deletes more than 1,000 rows[\s\S]*their own terminal/)
  const free = hook(`${LIVE} -c "select 1"`)
  assert.deepEqual([free.status, free.stdout, free.stderr], [0, '', ''])
})
