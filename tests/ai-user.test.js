// Claude opens a database only as "ai_agent". Only text goes in; no database is ever contacted.
'use strict'
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const SCRIPTS = path.join(__dirname, '..', 'skills', 'vibe-code-properly', 'scripts')
const { otherUser } = require(path.join(SCRIPTS, 'ai-user.js'))
const { database } = require(path.join(SCRIPTS, 'database.js'))
const fine = (commands, cwd) => { for (const c of commands) assert.equal(otherUser(c, cwd), false, c) }
const refused = (commands, cwd) => { for (const c of commands) assert.equal(otherUser(c, cwd), true, c.slice(0, 200)) }

test('ai_agent is fine, however it is written', () => fine([
  'psql -U ai_agent -d app -c "select 1"', 'psql -Uai_agent app', 'psql -U "ai_agent" app', 'psql -d app --username=ai_agent', 'psql -tAU ai_agent app -c "select 1; select 2"',
  'psql -d app -c "select 1" -U ai_agent', 'psql postgres://ai_agent@db.example.com/app', 'psql "postgresql://ai_agent.myproject:pw@db.example.com:6543/app?a=1&b=2"',
  'psql "host=db.example.com user=ai_agent dbname=app"', 'PGUSER=ai_agent psql -h db.example.com app', '$env:PGUSER = "ai_agent"; psql -h db.example.com app',
  'psql "$AI_LIVE_DATABASE_URL" -c "select 1"', 'psql "${AI_TEST_DATABASE_URL}"', 'psql $env:AI_LIVE_DATABASE_URL -c "select 1"', 'set -a; . ./.env.local; set +a; psql "$AI_LIVE_DATABASE_URL"',
  'mysql -h db.example.com -u ai_agent -p app', 'mysql -uai_agent app', 'mysqldump --user=ai_agent app', 'mongosh "$AI_LIVE_MONGO_URL"', 'mongosh "mongodb+srv://ai_agent@c.example.net/app"', 'sqlcmd -S db.example.com -U ai_agent',
  'pg_dump "$AI_LIVE_DATABASE_URL" -Fc -f backup.dump', 'ssh me@server "docker exec db psql -U ai_agent -d app -c \'select 1\'"', 'docker exec mysql mysql -u ai_agent app', 'docker compose exec -T mysql sh -c "mysql -u ai_agent app"',
  'DATABASE_URL="$AI_LIVE_DATABASE_URL" node -e "prisma.user.count()"', 'node -e "new (require(\'pg\').Client)(process.env.AI_LIVE_DATABASE_URL)"',
]))

test('any other login is refused, also for reading', () => refused([
  'psql "$DATABASE_URL" -c "select 1"', 'psql $env:DATABASE_URL -c "select 1"', 'psql app', 'psql -U postgres app', 'psql -h db.example.com -U app app -c "select 1"', 'psql postgres://app:pw@db.example.com/app',
  'psql "service=live"', 'PGUSER=postgres psql app', 'mysql -u root app', 'mysql app', 'mysqldump app', 'mongosh "$MONGO_URL"', 'sqlcmd -S db.example.com -E', 'pg_dump "$DATABASE_URL" -f a.dump',
  'docker exec -i db psql -U me -c "select 1"', 'ssh me@server psql app', 'ssh me@server \'docker exec db sh -c "psql -U \\$POSTGRES_USER app"\'', 'sudo -u postgres psql', '/usr/bin/psql app', '& "C:/pg/bin/psql.exe" app',
  'for c in a b; do docker exec $c psql -U postgres; done', 'echo "select 1" | psql app', 'echo "$(psql app)"', 'psql.exe app',
  'node -e "new (require(\'pg\').Client)(process.env.DATABASE_URL)"', 'python3 - <<\'PY\'\nimport psycopg2\npsycopg2.connect("postgres://app:pw@db.example.com/app")\nPY',
]))

test('commands that only mention a tool, and databases on this computer, are free', () => fine([
  'which psql', 'command -v psql pg_dump', 'Get-Command psql', "bash -lc 'which docker psql'", 'psql --version', 'mysql --help', 'npm install pg mysql mongo', 'brew install mysql', 'docker logs mysql', 'docker run -d mysql:8', 'pgrep -af "pg_dump|rclone"',
  'git commit -m "use psql -U postgres"', "git commit -F - <<'EOF'\nuse psql app\nEOF", 'grep -rn "psql|pg_dump" docs', 'cat a.md | grep psql', 'cat docs/psql.md', 'rg "psql -U" | head', 'ssh me@server "grep -rn \\"psql app\\" docs"', 'grep -E "a|(psql)" x', 'gh pr create --title "a" --body "runs psql app; then stops"', "cat > notes.md <<'EOF'\nrun psql -U postgres\nEOF",
  'psql -h localhost -U postgres app', 'psql postgres://postgres:pw@localhost:5432/app', 'PGHOST=127.0.0.1 psql app', 'sqlite3 app.db "select 1"', 'redis-cli get a', 'wrangler d1 execute app --remote --command "select 1"',
  'npm test', 'python -c "import psycopg2; print(psycopg2.__version__)"', 'node -e "console.log(1)"', 'pg_restore --list a.dump',
]))

for (const [what, command] of [
  ['the right name and another one', 'psql -U ai_agent -U postgres app'],
  ['another name after the query', 'psql -U ai_agent -c "select 1; select 2" -U postgres'],
  ['a second command with another name', 'psql -U ai_agent -c "select 1"; psql -U postgres -c "select 1"'],
  ['a name that only starts the same', 'psql -U ai_agent2 app'],
  ['a name in capitals', 'psql -U AI_AGENT app'],
  ['the name only in the query', 'psql app -c "select \'ai_agent\'"'],
  ['the name as a setting', 'U=postgres; psql -U $U app'],
  ['the name only as the database', 'psql -d ai_agent'],
  ['the name only as the password', 'psql postgres://app:ai_agent@db.example.com/app'],
  ['the app address with the name beside it', 'psql "$DATABASE_URL" -U ai_agent'],
  ['switching user inside psql', "psql -U ai_agent app -c '\\c app postgres'"],
  ['the app address copied into an AI setting', 'AI_LIVE_DATABASE_URL=$DATABASE_URL; psql "$AI_LIVE_DATABASE_URL"'],
  ['the same with quotes and export', 'export AI_LIVE_DATABASE_URL="$DATABASE_URL" && psql "$AI_LIVE_DATABASE_URL"'],
  ['a setting that only contains AI_', 'psql "$MAIN_AI_DATABASE_URL"'],
  ['line breaks', 'psql \\\n  -U postgres \\\n  app'],
  ['a local address beside a live one', 'psql -h localhost -c "select 1" && psql app'],
  ['localhost on another computer', 'ssh me@server psql -h localhost -U postgres'],
  ['a name that looks local', 'psql -h localhost.example.com -U app'],
  ['a script written and run in one go', "cat > a.sh <<'EOF'\npsql app\nEOF\nssh me@server bash -s < a.sh"],
  ['the option before the program is not a container', 'docker exec -i -u postgres db psql app'],
  ['quotes that close after a search', 'ssh me@server "grep a b"; psql app; echo "done"'],
  ['the same inside a longer line', `ssh me@server 'echo "$(apt list | grep -c new)"; ls 2>&1 | grep -v "not there"; docker exec db psql -U app -Atc "select 1"'`],
  ['the same with single quotes and spaces', "ssh me@server 'ls; grep a b ' ; psql app; echo 'done'"],
  ['a mention beside a real one', 'which psql && psql app'],
  ['a search in front, over ssh', 'ssh me@server "grep a b; psql app"'],
]) test(`break: ${what}`, () => refused([command]))

test('scripts on this computer are read before they run', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-user-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  fs.writeFileSync(path.join(cwd, 'bad.sh'), '#!/bin/bash\nfor c in "$@"; do docker exec $c psql -U postgres; done\n')
  fs.writeFileSync(path.join(cwd, 'good.sh'), '# not: psql -U postgres\npsql -U ai_agent app\n')
  refused(['bash bad.sh', './bad.sh a', 'ssh me@server bash -s < bad.sh', 'cat bad.sh | ssh me@server bash', '. ./bad.sh', 'sh -x bad.sh'], cwd)
  fine(['bash good.sh', 'ssh me@server bash -s < good.sh', 'cat bad.sh', 'bash missing.sh', 'bash .'], cwd)
})

test('break: odd input and very long text neither crash nor hang', () => {
  for (const c of [undefined, null, '', 5, {}, '\u0000', '<<', 'psql -U', "cat <<'EOF'"]) assert.doesNotThrow(() => otherUser(c), String(c))
  const start = Date.now()
  refused([`psql ${'x '.repeat(50_000)}`, 'psql app; '.repeat(3000), `${'<<A '.repeat(5000)}\npsql app`, `cat > a <<A\n${'\n'.repeat(50_000)}; psql app`])
  assert.ok(Date.now() - start < 5000, `took ${Date.now() - start} ms`)
})

test('through the database check: refused with the way to create the user, then the older rules', () => {
  const run = (command) => database({ tool_name: 'Bash', tool_input: { command } })
  const no = run('psql "$DATABASE_URL" -c "select 1"')
  assert.equal(no.decision, 'deny')
  assert.match(no.reason, /ai_agent[\s\S]*reference\/database\.md[\s\S]*chat/i)
  assert.equal(run('psql "$AI_LIVE_DATABASE_URL" -c "select 1"'), null)
  assert.equal(run('psql "$AI_LIVE_DATABASE_URL" -c "insert into a values (1)"').decision, 'ask')
  assert.equal(run('psql "$AI_LIVE_DATABASE_URL" -c "delete from a"').decision, 'deny')
  assert.equal(run('npx prisma migrate deploy').decision, 'ask')
})

test('as a hook: a read with the wrong login is stopped', () => {
  const hook = (command) => spawnSync(process.execPath, [path.join(SCRIPTS, 'check.js')], { cwd: os.tmpdir(), encoding: 'utf8', input: JSON.stringify({ cwd: os.tmpdir(), tool_name: 'Bash', tool_input: { command } }) })
  const no = hook('pg_dump "$DATABASE_URL" -f a.dump')
  assert.equal(no.status, 2)
  assert.match(no.stderr, /ai_agent/)
  assert.deepEqual([hook('pg_dump "$AI_LIVE_DATABASE_URL" -f a.dump').status, hook('which psql').status], [0, 0])
})
