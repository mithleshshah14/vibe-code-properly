// vibe-code-properly database check. No dependencies. Used by check.js.
// A change to a database that is not clearly on this computer needs the person's yes; a delete that is not
// provably 1,000 rows or fewer is refused.
// Limit: it reads the text of the command. It can't see inside scripts, apps or migration files.
'use strict'
const fs = require('fs')
const path = require('path')

const MAX_ROWS = 1000
const CLIENT = /\b(psql|mysql|mariadb|sqlite3|mongosh?|redis-cli|sqlcmd|(?:turso|cockroach)\s[^|;&]*\b(?:shell|sql)|wrangler\s+d1\s+execute)\b(?:\.exe\b)?(?![-\w]*[./]\w)/gi
const CODE = /\b(node|deno|bun|tsx|ts-node|python3?|py|ruby|php)\b[^|;&]*(\s-(e|c|r|p)\b|\s--eval\b|\s-?\s*<<)/i
const LIBRARY = /\b(prisma|pg|postgres\w*|mysql\w*|mongo\w*|sqlite\w*|knex|drizzle|sequelize|typeorm|psycopg\w*|sqlalchemy|supabase|i?o?redis|DATABASE_URL)\b/i // or `list.remove(x)` would count
// Tools that change tables. They usually read the database address from a settings file, so we can't see which one it is.
const TOOL = new RegExp([
  'prisma\\s+(migrate\\s+(deploy|dev|reset|resolve)|db\\s+(push|execute|seed))', 'drizzle-kit\\s+(push|migrate|drop)',
  'supabase\\s+(db\\s+(push|reset)|migration\\s+(up|down|repair))', 'knex\\s+(migrate|seed):\\w+', 'sequelize(-cli)?\\s+db:\\w+',
  'typeorm\\S*\\s+[^|;&]*(migration:(run|revert)|schema:(sync|drop))', '(rails|rake)\\s+db:\\w+', 'manage\\.py\\s+(migrate|flush|loaddata)',
  'artisan\\s+(migrate|db:)\\S*', 'alembic\\s+(upgrade|downgrade)', '(flyway|liquibase|atlas|dbmate|goose)\\s[^|;&]*\\b(migrate|update|apply|up|down|clean|drop)',
  'wrangler\\s+d1\\s+migrations\\s+apply', '(pg_restore(?![^|;&]*\\s(--list|-l)\\b)|mongorestore|mysqlimport|mongoimport|dropdb|createdb)',
  '(npm|pnpm|yarn|bun)\\s+(run\\s+)?[\\w:-]*(migrat|db[:-](push|reset|seed|drop))[\\w:-]*',
].map((s) => `\\b${s}\\b`).join('|'), 'gi')

const WRITE = [
  [/\binsert\s+(ignore\s+)?into\b|\breplace\s+into\b|\bmerge\s+into\b|\bcopy\s+[\w."]+[^;]*\sfrom\b|\bload\s+data\b/i, 'adds rows'],
  [/\bupdate\s+(only\s+)?[\w."`[\]]+\s+(as\s+)?(\w+\s+)?set\b/i, 'changes rows'],
  [/\bdelete\s+([\w.,`"*]+\s+)?from\b/i, 'deletes rows'],
  [/\b(create|alter|drop|rename)\s+(or\s+replace\s+|unique\s+|temp\w*\s+|materialized\s+)*(table|index|view|schema|database|type|function|trigger|policy|role|user|sequence|extension|column)\b/i, 'changes how the database is built'],
  [/(^|[;"'\n])\s*(call|do|exec|execute|comment\s+on|refresh|reindex|cluster|vacuum)\s|\bsetval\s*\(/i, 'runs a routine that can change data'],
  [/\b(grant|revoke)\s[^;]+\s(to|from)\s/i, 'changes who has access'],
  [/\.(insert(One|Many)|create(Many)?|update(One|Many)?|upsert|replaceOne|bulkWrite|findOneAnd\w+|delete(One)?|save|destroy)\s*\(/, 'changes records'],
]
const REDIS = /\bredis-cli\b[^|;&]*\s(set\w*|del|unlink|expire|h(set|del)|[lrsz](push|pop|add|rem)|rename|incr|decr|restore|eval)\b/i
// These delete an unknown number of rows, so they can't be shown to stay under the limit.
const WIPE = [
  [/\btruncate\s+(table\s+)?["`\w]/i, 'TRUNCATE empties a whole table'],
  [/\bdrop\s+(table|database|schema)\b|\bdropdb\b/i, 'DROP removes a whole table or database'],
  [/\.(deleteMany|remove|drop|dropDatabase|truncate)\s*\(/, 'this deletes an unknown number of records'],
  [/\bredis-cli\b[\s\S]*\bflush(all|db)\b/i, 'FLUSH empties the whole store'],
  [/\bmigrate\s+reset\b|--(force-reset|accept-data-loss)\b|\bsupabase\s+db\s+reset\b|\bdb[:-](drop|reset)\b|\bmanage\.py\s+flush\b|\bmigrate:(fresh|reset|refresh)\b|\bschema:drop\b|\bflyway\s[^|;&]*clean\b|\bliquibase\s[^|;&]*drop/i, 'this can wipe the whole database'],
]
const LOOP = /\bfor\s+\w+\s+in\b|\bfor\s*\(|\b(while|until)\s|\bxargs\b|\bforeach\b|\\watch\b/i

const KEY = '(?:[\\w"`]+\\.)?["`]?(id|_id|uuid|ctid|rowid)["`]?'
const VALUE = "(?:\\d+|\\$\\d+|\\?|(?:'\\\\'')?'?[\\w@.:-]+'(?:\\\\''?)?)" // a number or a 'text', also as '\''text'\'' inside shell quotes
/** The most rows one DELETE can remove, or Infinity when the text doesn't show it. Linked rows are not counted. */
function mostRows(sql) {
  const table = /^delete\s+from\s+([\w."`]+)/i.exec(sql)?.[1]
  if (!table) return Infinity
  const safe = (rest) => !/\bor\b|\|\|[^|;&]*[=<>]/i.test(rest) // MySQL reads || as OR
  const one = new RegExp(`\\bwhere\\s+${KEY}\\s*=\\s*${VALUE}(?![\\w.])([\\s\\S]*)$`, 'i').exec(sql)
  if (one && safe(one[2])) return 1
  const listed = new RegExp(`\\bwhere\\s+${KEY}\\s+in\\s*\\((\\s*${VALUE}(?:\\s*,\\s*${VALUE})*\\s*)\\)([\\s\\S]*)$`, 'i').exec(sql)
  if (listed && safe(listed[3])) return listed[2].split(',').length
  const picked = new RegExp(`\\bwhere\\s+${KEY}\\s+in\\s*\\(\\s*select\\s+(?:\\w+\\.)?["\`]?(\\w+)["\`]?\\s+from\\s+([\\w."\`]+)[\\s\\S]*\\slimit\\s+(\\d+)\\s*\\)([\\s\\S]*)$`, 'i').exec(sql)
  if (picked && picked[1].toLowerCase() === picked[2].toLowerCase() && picked[3] === table && safe(picked[5])) return Number(picked[4])
  const limited = !sql.includes('(') && /\slimit\s+(\d+)\s*(["';]|$)/i.exec(sql.replace(/'[^']*'/g, "''")) // MySQL and SQLite
  return limited ? Number(limited[1]) : Infinity
}

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0|host\.docker\.internal)$/i
/** True only when every database named in the command is plainly on this computer. */
function isLocal(command, mentions) {
  if (/\b(ssh|kubectl|fly|flyctl|heroku|railway|gcloud|aws|az|pscale|turso)\s|--(remote|linked|db-url)\b|\$(env:|\{)?\w*(URL|URI|DSN|HOST|SERVER|CONN|DATABASE)/i.test(command)) return false
  const hosts = [
    ...[...command.matchAll(/\b(?:postgres(?:ql)?|mysql2?|mariadb|mongodb(?:\+srv)?|rediss?|libsql|sqlserver):\/\/(?:[^\s@'"]*@)?(\[[^\]]*\]|[^:/\s'"?,;]+)/gi)].map((m) => m[1]),
    ...[...command.matchAll(/(?:\s-h\s*|\s--host[= ]\s*|\b(?:PG|DB_?|MYSQL_)HOST=|\bhost=)["']?([^\s"']+)/g)].map((m) => m[1]),
  ]
  const files = (command.match(/\bsqlite3\b|\s--local\b/g) || []).length
  return hosts.every((h) => LOCAL_HOST.test(h)) && hosts.length + files >= Math.max(1, mentions)
}

/** SQL files the command feeds in: { text, unread } */
function sqlFiles(command, cwd) {
  let text = '', unread = false
  const re = /(?:\s-f\s*|\s--file[= ]\s*|[^<\d]<\s*|\.read\s+|\\i\s+|\bsource\s+|\bcat\s+|\bGet-Content\s+)("[^"]+"|'[^']+'|[^\s;|&<>"']+)/g
  for (const [, name] of command.matchAll(re)) {
    const file = path.resolve(cwd, name.replace(/["']/g, ''))
    try { if (fs.statSync(file).size > 5e6) unread = true; else text += ';\n' + fs.readFileSync(file, 'utf8') } catch { unread = true }
  }
  return { text, unread }
}

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--(\s.*)?$/gm, ' ')
const deletes = (s) => s.split(';').flatMap((x) => x.split(/(?=\bdelete\s+(?:[\w.,`"*]+\s+)?from\b)/i).filter((y) => /^delete\s/i.test(y)))

/** Judges text that will reach a database: { refuse } or { does: [...] }. */
function judge(text) {
  const clean = strip(text)
  const wipe = WIPE.find(([re]) => re.test(text) || re.test(clean))
  if (wipe) return { refuse: wipe[1] }
  const found = deletes(clean)
  const rows = found.reduce((n, d) => n + mostRows(d), 0)
  const hidden = deletes(text).length > found.length // one sits behind what looks like a comment: don't guess
  if (hidden || rows > MAX_ROWS || (found.length && LOOP.test(text))) return { refuse: 'this delete does not show that it stays within 1,000 rows in total' }
  const does = WRITE.filter(([re]) => re.test(text) || re.test(clean)).map(([, d]) => (d === 'deletes rows' ? `deletes at most ${rows} row${rows === 1 ? '' : 's'}, plus any rows linked to them` : d))
  if (REDIS.test(text)) does.push('changes stored values')
  return { does }
}

/** null = nothing to say; { decision: 'ask' | 'deny', reason } otherwise. `input` is the Claude Code hook input. */
function database(input) {
  const tool = String(input.tool_name ?? '')
  const cwd = input.cwd || process.cwd()
  let verdict
  if (tool.startsWith('mcp__')) {
    if (!/sql|quer|migrat|database|postgres|supabase|neon|mongo|planetscale|turso|redis|(^|_)d1(_|$)/i.test(tool)) return null
    const action = tool.split('__').slice(2).join('__')
    const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [])
    verdict = judge(strings(input.tool_input).join(';\n'))
    if (/delete[-_]?many|drop|truncate|reset|flush/i.test(action)) verdict = { refuse: 'this deletes an unknown number of records' }
    else if (!verdict.refuse && !verdict.does.length && /migrat(e|ion)|insert|update|delete|create|write|merge|restore/i.test(action) && !/^(list|get|read|search)/i.test(action)) verdict = { does: ['changes the database'] }
  } else {
    // Text given to git or a search is not run: `git commit -m "delete from cart"`.
    const command = String(input.tool_input?.command ?? '').replace(/(^|[|;&(\n]\s*)(git|gh|grep|rg)\s("[^"]*"|'[^']*'|[^|;&"'\n])*/g, '$1')
    const clients = (command.match(CLIENT) || []).length, tools = command.match(TOOL) || []
    if (!clients && !tools.length && !(CODE.test(command) && LIBRARY.test(command))) return null
    const files = clients || tools.length ? sqlFiles(command, cwd) : { text: '', unread: false }
    verdict = judge(command + files.text)
    if (!verdict.refuse) {
      if (tools.length) verdict.does.push(`runs "${tools[0].trim()}", which can change or delete data`)
      const source = clients && (files.unread || /\s(-c|-e|--command|--eval|--execute)[= ]?\s*["']?\$/.test(command) || (new RegExp(`\\|\\s*[^|]*(${CLIENT.source})`, 'i').test(command) && !files.text))
      if (source) verdict.does.push('runs something this check could not read')
    }
    if ((verdict.refuse || verdict.does.length) && isLocal(command, clients + tools.length)) return null
  }
  if (verdict.refuse) return { decision: 'deny', reason: refusal(verdict.refuse) }
  if (!verdict.does.length) return null
  if (['bypassPermissions', 'dontAsk'].includes(input.permission_mode)) return { decision: 'deny', reason: `vibe-code-properly: this command ${verdict.does.join(', and ')}, on a database that may be your live one. That needs the person's yes, and this Claude Code session is set not to ask. Claude: stop and tell them what it would change. They can run it in their own terminal window, or switch the permission mode and ask again.` }
  return { decision: 'ask', reason: `vibe-code-properly: this may be your LIVE database. The command ${verdict.does.join(', and ')}.
Say yes only if Claude has told you what this affects and, when existing data is deleted or changed, asked if you want a backup first. If not, say no.` }
}

const refusal = (why) => `vibe-code-properly: stopped, ${why}. On a database that may be live, Claude never deletes more than 1,000 rows, and it has to be visible in the command.
Claude: count the rows first and tell the person what would go. For 1,000 rows or fewer, name them: DELETE FROM orders WHERE id IN (SELECT id FROM orders WHERE ... LIMIT 1000). Do not split a bigger delete into parts, use a loop, or move it into a script to get past this.
If more than 1,000 rows must go: offer a backup, then give the person the command to run themselves in their own terminal window.`

module.exports = { database, mostRows }
