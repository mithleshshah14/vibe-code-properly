// vibe-code-properly database user check. No dependencies. Used by database.js.
// Claude opens a database only as the user "ai_agent", which can't change live data.
// Limit: it reads the text of the command, and shell scripts and SQL files on this computer that the command runs.
'use strict'
const fs = require('fs')
const path = require('path')

const OURS = /^ai_agent(\.[\w-]+)?$/ // hosted services add their project: ai_agent.myproject
const OPENS = /(?<![-\w.$])(psql|pg_dump(?:all)?|mysql(?:dump)?|mariadb(?:-dump)?|mongosh?|mongodump|mongoexport|sqlcmd)(?:\.exe)?(?![-\w:=]|[./]\w|["']?\s+(?:--version|--help|-V)\b)/gi
/** Drops commands that only name a tool or search for one, such as `git commit -m "delete from cart"`. Their text is not run. */
function withoutMentions(command, tools) {
  // Text in quotes belongs to the command only when it opens like an argument: in `ssh me "grep a"; psql "x"` the middle does not.
  const quoted = `(?<=[\\s=])(?:"(?![\\s;|&)])[^"]*"|'(?![\\s;|&)])[^']*'|\\\\"[^"\\\\]*\\\\")`
  return command.replace(new RegExp(`(^|[|;&(\\n"'\`]\\s*)(?:sudo\\s+|xargs\\s+(?:-\\S+\\s+)*)?(?:${tools})\\s(?:${quoted}|[^|;&"'\\n)])*`, 'gi'), '$1')
}
const NOT_RUN = ['git', 'gh', '[ef]?grep', 'rg', 'pgrep', 'pkill', 'which', 'whereis', 'type', 'command\\s+-v', 'Get-Command', 'Select-String', 'man', 'cat', 'ls',
  'npm', 'pnpm', 'yarn', 'pip3?', 'brew', 'apt(?:-get)?', 'apk', 'choco', 'winget', 'systemctl', 'service',
  'docker\\s+(?:compose\\s+)?(?:logs|ps|up|start|stop|restart|pull|images|inspect|rm)'].join('|')

const CODE = /\b(node|deno|bun|tsx|ts-node|python3?|py|ruby|php)\b[^|;&]*(\s-(e|c|r|p)\b|\s--eval\b|\s-?\s*<<)/i
const LIBRARY = /\b(prisma|pg|postgres\w*|mysql\w*|mongo\w*|sqlite\w*|knex|drizzle|sequelize|typeorm|psycopg\w*|sqlalchemy|supabase|i?o?redis|DATABASE_URL)\b/i // or `list.remove(x)` would count

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0|host\.docker\.internal)$/i
const ELSEWHERE = /\b(ssh|kubectl|fly|flyctl|heroku|railway|gcloud|aws|az|pscale|turso)\s|--(remote|linked|db-url)\b/i
/** True only when every database named in the text is plainly on this computer. */
function isLocal(command, mentions) {
  if (ELSEWHERE.test(command) || /\$(env:|\{)?\w*(URL|URI|DSN|HOST|SERVER|CONN|DATABASE)/i.test(command)) return false
  const hosts = [
    ...[...command.matchAll(/\b(?:postgres(?:ql)?|mysql2?|mariadb|mongodb(?:\+srv)?|rediss?|libsql|sqlserver):\/\/(?:[^\s@'"]*@)?(\[[^\]]*\]|[^:/\s'"?,;]+)/gi)].map((m) => m[1]),
    ...[...command.matchAll(/(?:\s-h\s*|\s--host[= ]\s*|\b(?:PG|DB_?|MYSQL_)HOST=|\bhost=)["']?([^\s"']+)/g)].map((m) => m[1]),
  ]
  const files = (command.match(/\bsqlite3\b|\s--local\b/g) || []).length
  return hosts.every((h) => LOCAL_HOST.test(h)) && hosts.length + files >= Math.max(1, mentions)
}

const URL_USER = /\b(?:postgres(?:ql)?|mysql2?|mariadb|mongodb(?:\+srv)?|sqlserver):\/\/([^\s:@/'"]*)(?::[^@\s'"]*)?@/gi
const names = (text, re) => [...text.matchAll(re)].map((m) => m[1])

/** Settings that hold ai_agent's address: AI_..._URL, or one filled from it in this command. */
function settings(command) {
  const filled = new Map([...command.matchAll(/(?:^|[\s;&"'(]|\$env:)(\w+)\s*=\s*("[^"\n]*"|'[^'\n]*'|\$\([^)\n]*\)|[^\s;&|]+)/g)].map((m) => [m[1], m[2]]))
  const good = (value) => /\bAI_\w*URL\b/.test(value) || names(value, URL_USER).some((n) => OURS.test(n))
  return (name) => (filled.has(name) ? good(filled.get(name)) : /^AI_\w*URL$/.test(name))
}

/** Is this one use of a database program (`text`, the program at `at`) plainly ai_agent? */
function asUs(text, at, before, isOurs) {
  const cut = /[;|&\n]/.exec(text.slice(at)) // a query can hold these signs, so after it only the user flag is looked for
  const use = text.slice(0, cut ? at + cut.index : text.length)
  const flag = /^(psql|pg_|sqlcmd)/i.test(text.slice(at)) ? '-[atAqXxwW]*U' : '-u'
  const found = [
    ...names(text.slice(at), new RegExp(`\\s(?:${flag}\\s*|--user(?:name)?[= ]\\s*)["']?([^\\s"']+)`, 'g')),
    ...names(use, URL_USER), ...names(use, /["'\s]user=([^\s'"]+)/g), ...names(text, /\\c(?:onnect)?\s+\S+\s+([\w.]+)/g),
  ]
  const urls = names(use, /\$(?:env:|\{)?(\w*(?:URL|URI|DSN|CONN\w*))\b/gi)
  if (!urls.every(isOurs) || !found.every((n) => OURS.test(n))) return false
  const setting = names(before + use, /\bPGUSER\s*=\s*["']?([^\s"';]+)/g).pop()
  return urls.length + found.length > 0 || OURS.test(setting ?? '')
}

/** The command without text that is only written down: searches, commit messages, notes saved to a file. */
function onlyRun(command) {
  let rest = command.replace(/\\\r?\n/g, ' ')
  for (let from = 0; ;) { // each "<<WORD ... WORD" block
    const start = /^([^\n]*)<<-?\s*["']?(\w+)["']?([^\n]*)\n/m.exec(rest.slice(from))
    if (!start) break
    const body = from + start.index + start[0].length
    const close = new RegExp(`^\\s*${start[2]}\\s*$`, 'm').exec(rest.slice(body))
    const line = start[1] + start[3]
    const file = />\s*["']?([^\s"'<>|;&]+)/.exec(line)?.[1]
    const usedAfter = file && close && rest.slice(body + close.index).includes(path.basename(file))
    if (close && (/(^|[;&]\s*)(git|gh)\s[^;&|]*$/.test(start[1]) || (/(^|[;&]\s*)(cat|tee)\s/.test(line) && !/\|/.test(line) && file && !usedAfter))) {
      rest = rest.slice(0, body) + rest.slice(body + close.index)
    }
    from = body
  }
  return withoutMentions(rest, NOT_RUN)
}

/** Shell scripts and SQL files on this computer that the command runs. */
function scripts(command, cwd) {
  const re = /(?:\b(?:bash|sh|zsh|pwsh|powershell)(?:\.exe)?\s+(?:-\w+\s+)*|[^<\d]<\s*|(?:^|[;&|\n]\s*)(?:\.|source|&)\s+|(?:^|[;&|\n]\s*)(?=\.\/)|\b(?:cat|Get-Content)\s+(?=[^\n;&|]*\|)|\s-f\s+)("[^"]+"|'[^']+'|[^\s;|&<>"']+)/g
  return names(command, re).map((name) => {
    try {
      const file = path.resolve(cwd, name.replace(/["']/g, ''))
      return fs.statSync(file).size > 5e6 ? '' : fs.readFileSync(file, 'utf8').replace(/^\s*(#|--).*$/gm, '')
    } catch { return '' } // not on this computer
  })
}

const CONTAINER = /\b(docker|podman|kubectl)\b[^\n;|&]*\sexec\s+(?:(?:-[uew]|--user|--env|--workdir)\s+\S+\s+|-\S+\s+)*$/ // `docker exec mysql ...`: a name
const uses = (run) => {
  const starts = [...run.matchAll(OPENS)].map((m) => m.index).filter((at) => !CONTAINER.test(run.slice(Math.max(0, at - 300), at)))
  return starts.map((at, i) => {
    const from = Math.max(...['\n', ';', '|', '&'].map((c) => run.lastIndexOf(c, at - 1))) + 1
    return { text: run.slice(from, starts[i + 1] ?? run.length), at: at - from, from }
  })
}

/** True when the command opens a database, not plainly on this computer, and it can't be seen that the user is ai_agent. */
function otherUser(command, cwd = process.cwd()) {
  if (typeof command !== 'string') return false
  const wrong = (raw) => {
    const run = onlyRun(raw)
    const isOurs = settings(run)
    const away = ELSEWHERE.test(run)
    const local = ({ text, at }) => !away && isLocal(text.slice(0, at) + /^[^;|&\n]*/.exec(text.slice(at))[0], 1)
    if (uses(run).some((u) => !local(u) && !asUs(u.text, u.at, run.slice(Math.max(0, u.from - 2000), u.from), isOurs))) return true
    if (!CODE.test(run) || !LIBRARY.test(run)) return false
    const urls = names(run, /\b(\w*(?:DATABASE|POSTGRES|PG|MYSQL|MONGO)\w*_UR[LI])\b/g)
    return !(urls.every(isOurs) && names(run, URL_USER).every((n) => OURS.test(n))) && !isLocal(run, 1)
  }
  return wrong(command) || scripts(command, cwd).some(wrong)
}

module.exports = { otherUser, isLocal, withoutMentions, CODE, LIBRARY }
