#!/usr/bin/env node
// vibe-code-properly commit check. No dependencies. As a hook it also runs the database check (database.js).
// As a Claude Code hook (PreToolUse): reads the hook input on stdin; exit 2 refuses the commit.
// By hand: node check.js <project folder>
// Limit: it matches text. It can prove the documents and breaking tests exist, reach the code and pass,
// not that they are any good.
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')
const { database } = require('./database.js')

const MIN_CASES = 5
const TINY_LINES = 3
const RUN_MS = 150_000 // below the hook's 200 s timeout: a hook that times out does not block
const TITLE = '(^|\\s)break: '
const CODE = /\.([mc]?[jt]sx?|vue|svelte)$/
const SCREEN = /\.([jt]sx|vue|svelte)$/
const TEST = /(^|\/)(__tests__|__mocks__)\/|^(src\/)?(tests?|e2e|cypress|playwright)\/|\.(test|spec)\.[mc]?[jt]sx?$/
const NOT_APP = /(^|\/)(\.[^/]+|node_modules)\/|^(dist|build|coverage|docs|mockups)\/|\.d\.ts$|\.config\.[mc]?[jt]s$|\.gradle\.kts$|\.(g|freezed)\.dart$/

// A project without a package.json: more languages, and their usual places and names for tests.
const ANY_CODE = /\.([mc]?[jt]sx?|vue|svelte|py|dart|kts?|java|swift|go|rs|rb|php|cs)$/
const ANY_TEST = /(^|\/)(tests?|androidTest|integration_test)\/|(^|\/)test_[^/]*\.py$|_(test|spec)\.\w+$|Tests?\.(java|kt|swift|cs)$/
const ANY_SCREEN = /\bWidget build\(|: some View\b|@Composable\b/
const ANY_FORM = /\b(TextField|TextFormField|SecureField)\(|@\w+\.(post|put|patch|delete)\(|\bmethods\s*=\s*[[(][^\])]*\b(POST|PUT|PATCH|DELETE)\b|@(Post|Put|Patch|Delete)Mapping\b|Route::(post|put|patch|delete)\(|request\.POST\b|\$_POST\b/
const ANY_BREAKING = /['"`]break: |\btest_?break/i

// Not in .ts files: there `<Input>` is a type, not a field.
const isForm = (f, body) => !/\.[mc]?ts$/.test(f) && /<(input|textarea|select|Input|Textarea|Select)\b|contentEditable/.test(body)
const isServer = (f, body) =>
  /(^|\/)pages\/api\//.test(f) ||
  /^\s*['"]use server['"]/m.test(body) ||
  (/(^|\/)(route|\+server)\.[jt]s$/.test(f) && /export\s[^\n]*\b(POST|PUT|PATCH|DELETE)\b/.test(body)) ||
  /export\s+(const\s+actions\b|(async\s+)?function\s+action\b|const\s+action\b)/.test(body) ||
  /\b(app|router|server|fastify)\.(post|put|patch|delete)\s*\(|@(Post|Put|Patch|Delete)\(|\.mutation\s*\(/.test(body) ||
  (!CODE.test(f) && ANY_FORM.test(body))

/** The folder of every `git commit` in a shell command: -C, else the last cd before it, else the current folder. */
function commitFolders(command, cwd) {
  const word = `(?:"[^"]*"|'[^']*'|[^\\s;&|"'])+`
  const re = new RegExp(`\\bgit(?:\\.exe)?((?:\\s+(?:-[cC]\\s+${word}|--?[\\w-]+(?:=${word})?))*)\\s+commit(?![\\w-])`, 'g')
  const clean = (p) => {
    let s = p.replace(/["']/g, '').replace(/^~(?=\/|$)/, os.homedir())
    if (process.platform === 'win32') s = s.replace(/^\/([a-z])(\/|$)/i, '$1:/') // Git Bash writes drive C as /c
    return s
  }
  return [...command.matchAll(re)].map((m) => {
    const at = [...m[1].matchAll(new RegExp(`-C\\s+(${word})`, 'g'))].pop()
    const cd = [...command.slice(0, m.index).matchAll(new RegExp(`(?:^|[\\s;&|(])(?:cd|Set-Location|pushd)\\s+(${word})`, 'gi'))].pop()
    const from = cd ? path.resolve(cwd, clean(cd[1])) : cwd
    const to = at ? path.resolve(from, clean(at[1])) : from
    return fs.existsSync(to) ? to : cwd // a path we can't work out (a variable, say): check where we are
  })
}

/** git with an argument list, never through a shell: file names are not trusted. */
function gitIn(folder) {
  return (...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } })
}

/** What the documents lack. `docs` are the changed .md files under docs/. */
function documents(docs, read, root, screen, input) {
  const specs = docs.map((f) => ({ f, body: read(f), type: /^\W*Type:\W*(new feature|change)\b/im.exec(read(f))?.[1].toLowerCase() })).filter((s) => s.type)
  if (!specs.length) return ['No spec (a short page saying exactly what will change). Add or update docs/<name>/spec.md with a line "Type: change" or "Type: new feature".']
  const lacking = specs.map(({ f, body, type }) => {
    const out = []
    const need = (ok, what) => { if (!ok) out.push(`${f}: ${what}`) }
    const beside = fs.readdirSync(path.join(root, path.dirname(f)))
    const has = (re) => beside.some((n) => re.test(n))
    if (type === 'new feature') {
      need(has(/prd[^/]*\.md$/i), 'a new feature needs prd.md (the requirements page) in the same folder.')
      need(has(/(design|tdd)[^/]*\.md$/i), 'a new feature needs design.md (the technical design) in the same folder.')
    }
    need(has(/plan[^/]*\.md$/i) || /^#+.*\bplan\b/im.test(body), 'add a "## Plan" heading with the steps (or plan.md beside it).')
    if (screen) {
      const mock = /^\W*Mockup:\W*(.+?)[`*\s]*$/im.exec(body)?.[1]
      need(mock && (/^none\b.{5,}/i.test(mock) || fs.existsSync(path.resolve(root, mock))), 'a screen file changed. Add "Mockup: docs/<name>/mockup.html" (the file must exist) or "Mockup: none, <why nothing visible changes>".')
    }
    if (input) need(/create, read, update,? (and )?delete/i.test(body), 'add a "## Create, read, update, delete" section.')
    return out
  })
  return lacking.some((l) => !l.length) ? [] : lacking.flat()
}

/** Which test runner the project uses, or null. */
function runner(root) {
  let pkg = {}
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw new Error(`package.json can't be read: ${e.message}`) }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  return ['vitest', 'jest'].find((n) => deps[n]) || null
}

/** Runs the breaking tests: { failed: [...], passed: Map(file -> number of cases) }. */
function runTests(root, name, files) {
  let dir = root, entry
  const rel = name === 'jest' ? 'node_modules/jest/bin/jest.js' : 'node_modules/vitest/vitest.mjs'
  while (!fs.existsSync(entry = path.join(dir, rel)) && path.dirname(dir) !== dir) dir = path.dirname(dir)
  const passed = new Map()
  if (!fs.existsSync(entry)) return { failed: [`${name} is in package.json but not installed. Run: npm install`], passed }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-'))
  const out = path.join(tmp, 'result.json')
  const full = files.map((f) => path.join(root, f))
  const args = name === 'jest'
    ? ['--json', `--outputFile=${out}`, '--testNamePattern', TITLE, '--runTestsByPath', ...full]
    : ['run', '--reporter=json', `--outputFile=${out}`, '-t', TITLE, ...full]
  try {
    const run = spawnSync(process.execPath, [entry, ...args], { cwd: root, timeout: RUN_MS, stdio: 'ignore', env: { ...process.env, CI: 'true' } })
    let results
    try { results = JSON.parse(fs.readFileSync(out, 'utf8')).testResults } catch { return { failed: [`The breaking tests did not finish (${run.error?.code || 'exit ' + run.status}). Run "npx ${name}${name === 'vitest' ? ' run' : ''}" to see why.`], passed } }
    const failed = []
    const real = (p) => { try { return fs.realpathSync.native(p) } catch { return p } }
    for (const r of results) {
      const f = path.relative(real(root), real(r.name)).replace(/\\/g, '/')
      const mine = r.assertionResults.filter((a) => new RegExp(TITLE).test(a.fullName))
      const red = mine.filter((a) => a.status === 'failed')
      failed.push(...red.map((a) => `This breaking test fails, fix the code: ${a.fullName}`))
      if (r.status === 'failed' && !red.length) failed.push(`${f} could not run. Run "npx ${name}${name === 'vitest' ? ' run' : ''}" to see why.`)
      passed.set(f.toLowerCase(), mine.filter((a) => a.status === 'passed').length)
    }
    return { failed, passed }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** { missing: [] } refuses the commit when not empty; `note` is shown to the person without refusing. */
function check(folder) {
  const ok = (note) => ({ missing: [], note })
  let root
  try { root = path.resolve(gitIn(folder)('rev-parse', '--show-toplevel').replace(/\r?\n$/, '')) } catch (e) {
    if (/not a git repository|must be run in a work tree/i.test(String(e.stderr))) return ok()
    throw e
  }
  const git = gitIn(root)
  const exists = (ref) => { try { git('rev-parse', '-q', '--verify', ref); return true } catch { return false } }
  if (!exists('HEAD') || exists('MERGE_HEAD')) return ok() // the first commit and merges are free

  const list = (...a) => git(...a).split('\0').filter(Boolean)
  const cache = new Map()
  const read = (f) => { if (!cache.has(f)) { try { cache.set(f, fs.readFileSync(path.join(root, f), 'utf8')) } catch { cache.set(f, '') } } return cache.get(f) }

  const untracked = list('ls-files', '-z', '--others', '--exclude-standard')
  const uncommitted = [...new Set([...list('diff', '-z', '--no-renames', '--name-only', 'HEAD', '--'), ...untracked])]
  const node = fs.existsSync(path.join(root, 'package.json'))
  const isTest = (f) => TEST.test(f) || (!node && ANY_TEST.test(f))
  const changed = uncommitted.filter((f) => (node ? CODE : ANY_CODE).test(f) && !isTest(f) && !NOT_APP.test(f) && read(f)) // deleted files are free
  if (!changed.length) return ok()

  // Tiny fix: a few lines, no new file, no server code.
  const added = new Set([...untracked, ...list('diff', '-z', '--no-renames', '--name-only', '--diff-filter=A', 'HEAD', '--')])
  if (changed.every((f) => !added.has(f) && !isServer(f, read(f)))) {
    const counts = list('diff', '-z', '--no-renames', '--numstat', 'HEAD', '--', ...changed.map((f) => `:(literal)${f}`)).map((l) => l.split('\t'))
    const sum = (i) => counts.reduce((n, c) => n + Number(c[i]), 0)
    if (sum(0) <= TINY_LINES && sum(1) <= TINY_LINES) return ok()
  }

  // Documents may have been committed earlier on this branch.
  let base = 'HEAD'
  const current = git('rev-parse', '--abbrev-ref', 'HEAD').trim()
  if (!['main', 'master', 'develop'].includes(current)) {
    const from = ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master'].find(exists)
    if (from) try { base = git('merge-base', 'HEAD', from).trim() } catch { /* unrelated histories */ }
  }
  const branch = [...new Set([...list('diff', '-z', '--no-renames', '--name-only', base, '--'), ...untracked])]
  const forms = changed.filter((f) => isForm(f, read(f)) || isServer(f, read(f)))
  const docs = branch.filter((f) => /^docs\/.*\.md$/i.test(f) && read(f))
  const missing = documents(docs, read, root, changed.some((f) => SCREEN.test(f) || (!node && ANY_SCREEN.test(read(f)))), forms.length > 0)
  if (forms.length && !branch.some((f) => f.endsWith('.feature') && /^\s*@.*\bbreak\b/m.test(read(f))))
    missing.push('No scenario tagged @break. Add one to a .feature file (plain-English test story), for example docs/<name>/<name>.feature.')

  if (!node) {
    if (!branch.some((f) => ANY_CODE.test(f) && isTest(f) && ANY_BREAKING.test(read(f))))
      missing.push('No breaking test in this change. Write a test whose title starts "break: " (or whose name starts "test_break" or "TestBreak") that attacks the changed code with bad values.')
    return { missing, note: missing.length ? undefined : 'vibe-code-properly: the documents and a breaking test are there, but the tests were not run. This check only runs Vitest and Jest. Run your tests yourself.' }
  }

  const name = runner(root)
  if (!name) {
    const note = 'vibe-code-properly: breaking tests were NOT checked, because package.json has neither Vitest nor Jest. To switch that on: npm install --save-dev vitest'
    return { missing, note }
  }

  // What each breaking test reaches through its imports.
  const all = new Set([...list('ls-files', '-z'), ...untracked].filter((f) => CODE.test(f)))
  const ends = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx']
  const find = (p) => [p, p.replace(/\.[mc]?jsx?$/, '')].flatMap((b) => ends.map((e) => b + e)).find((f) => all.has(f))
  const importsOf = (f) => [...read(f).replace(/import\s+type\s[^;'"]*?from\s*['"][^'"]+['"]/g, '').matchAll(/(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*(['"])((?:(?!\1)[^\n])+)\1/g)]
    .map(([, , p]) => {
      if (p.startsWith('.')) return find(path.posix.join(path.posix.dirname(f), p))
      const rest = p.replace(/^\$lib\//, 'src/lib/').replace(/^[@~]\//, '') // common shortcuts for the project folder
      return find(rest) || find(`src/${rest}`)
    }).filter(Boolean)
  const reach = (test) => {
    const seen = new Set([test]), todo = [test]
    while (todo.length) for (const f of importsOf(todo.pop())) if (!seen.has(f)) { seen.add(f); todo.push(f) }
    return seen
  }
  const used = [...all]
    .filter((f) => /\.(test|spec)\.|(^|\/)__tests__\//.test(f) && !/(^|\/)(e2e|cypress|playwright)\//.test(f) && /['"`](?:[^'"`\n]*\s)?break: /.test(read(f)))
    .map((f) => ({ f, reach: reach(f) }))
    .filter((t) => changed.some((f) => t.reach.has(f)))
  if (!used.length) missing.push(`No breaking test uses the changed code. Write a test whose title starts "break: " and that imports, for example, ${changed[0]}`)
  else for (const f of forms) if (!used.some((t) => t.reach.has(f))) missing.push(`${f}: takes input from people, but no "break: " test imports it.`)
  if (missing.length) return { missing }

  const { failed, passed } = runTests(root, name, used.map((t) => t.f))
  if (failed.length) return { missing: failed }
  const cases = (tests) => tests.reduce((n, t) => n + (passed.get(t.f.toLowerCase()) || 0), 0)
  if (!cases(used)) return { missing: [`No breaking test really ran. Check that your ${name} settings include these files: ${used.map((t) => t.f).join(', ')}`] }
  for (const f of forms) {
    const n = cases(used.filter((t) => t.reach.has(f)))
    if (n < MIN_CASES) missing.push(`${f}: only ${n} bad values tried, at least ${MIN_CASES} needed.`)
  }
  return { missing }
}

const refusal = (missing) => `vibe-code-properly: this commit is not ready yet.
${missing.map((m) => `- ${m}`).join('\n')}
Claude: follow the vibe-code-properly skill and do the missing work. Do not work around this check.
You (the person): to commit anyway, run "git commit" yourself in your own terminal window. The check only watches Claude.`

const crashed = (e) => `vibe-code-properly: the check itself failed, so a commit or database command is stopped. This is a problem in the check or the setup, not proof your code is wrong.
${String(e.stderr || e.message).trim()}
You (the person) can still run the command in your own terminal window.`

function main(arg) {
  if (arg) {
    try {
      const { missing, note } = check(path.resolve(arg))
      if (note) console.log(note)
      console.log(missing.length ? refusal(missing) : 'vibe-code-properly: fine to commit.')
      process.exitCode = missing.length ? 1 : 0
    } catch (e) { console.error(crashed(e)); process.exitCode = 1 }
    return
  }
  let raw = ''
  try {
    raw = fs.readFileSync(0, 'utf8')
    const input = JSON.parse(raw)
    const db = database(input)
    if (db?.decision === 'deny') {
      console.error(db.reason)
      process.exitCode = 2 // Claude Code: exit 2 blocks the command
      return
    }
    const folders = commitFolders(String(input.tool_input?.command ?? ''), input.cwd || process.cwd())
    const notes = []
    for (const folder of new Set(folders)) {
      const { missing, note } = check(folder)
      if (note) notes.push(note)
      if (missing.length) {
        console.error([...notes, refusal(missing)].join('\n'))
        process.exitCode = 2
        return
      }
    }
    const out = {}
    if (notes.length) out.systemMessage = notes.join('\n')
    if (db) out.hookSpecificOutput = { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: db.reason }
    if (Object.keys(out).length) console.log(JSON.stringify(out))
  } catch (e) {
    console.error(crashed(e))
    // Only block what looks like a commit or a database command; a broken check must not stop everything else.
    process.exitCode = /\bgit\b[\s\S]*\bcommit\b|\b(psql|pg_dump(all)?|mysql(dump)?|mariadb|sqlite3|mongo\w*|redis-cli|migrate|sql(cmd)?)\b/i.test(raw) ? 2 : 1
  }
}

if (require.main === module) main(process.argv[2])
module.exports = { check, commitFolders }
