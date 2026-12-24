// Small made-up projects in temp folders. The test runners are stand-ins that write the same JSON
// report shape as Jest and Vitest, so these tests need nothing installed.
'use strict'
const { describe, test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync, spawnSync } = require('child_process')

const CHECK = path.join(__dirname, '..', 'skills', 'vibe-code-properly', 'scripts', 'check.js')
const { check, commitFolders } = require(CHECK)

// Each test file says how many cases pass or fail in a comment: "// cases: 6 passed".
const STUB = `const fs = require('fs')
const out = process.argv.find((a) => a.startsWith('--outputFile=')).slice(13)
const files = process.argv.slice(2).filter((a) => !a.startsWith('-') && fs.existsSync(a) && fs.statSync(a).isFile())
fs.writeFileSync(out, JSON.stringify({ testResults: files.map((name) => {
  const [, n, status] = /cases: (\\d+) (\\w+)/.exec(fs.readFileSync(name, 'utf8'))
  return { name, status, assertionResults: Array.from({ length: +n }, (_, i) => ({ fullName: 'break: value ' + i, status })) }
}) }))`

function project(t, runner, { folder = 'app' } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-test-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const dir = path.join(tmp, folder)
  fs.mkdirSync(dir)
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'ignore' })
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s) }
  git('init', '-q', '-b', 'main')
  put('.gitignore', 'node_modules')
  if (runner !== undefined) put('package.json', JSON.stringify({ devDependencies: runner ? { [runner]: '*' } : {} }))
  if (runner === 'jest') put('node_modules/jest/bin/jest.js', STUB)
  if (runner === 'vitest') put('node_modules/vitest/vitest.mjs', `import { createRequire } from 'module'\nconst require = createRequire(import.meta.url)\n${STUB}`)
  put('README.md', 'x')
  git('add', '.')
  git('commit', '-qm', 'start')
  return { dir, put, git, missing: () => check(dir).missing, note: () => check(dir).note }
}
const has = (list, re) => assert.ok(list.some((x) => re.test(x)), JSON.stringify(list))
const route = 'export async function POST() {\n  const a = 1\n  const b = 2\n  return a + b\n}\n'
const breaking = (cases, status = 'passed', from = '../app/api/item/route') =>
  `// cases: ${cases} ${status}\nimport { POST } from ${JSON.stringify(from)}\nit('break: empty', () => {})\n`
const spec = (type = 'change') => `Type: ${type}\n\n## Create, read, update, delete\n\n## Plan\n`
const story = '  @break\n  Scenario: empty name\n'

for (const runner of ['jest', 'vitest']) {
  describe(runner, () => {
    test('refuses until the spec, scenario and breaking tests exist, then passes', (t) => {
      const p = project(t, runner)
      p.put('app/api/item/route.ts', route)
      const m = p.missing()
      has(m, /No spec/)
      has(m, /@break/)
      has(m, /No breaking test uses/)
      p.put('docs/item/spec.md', spec())
      p.put('docs/item/item.feature', story)
      p.put('tests/item.test.ts', breaking(2))
      has(p.missing(), /only 2 bad values/)
      p.put('tests/item.test.ts', breaking(6, 'failed'))
      has(p.missing(), /fails, fix the code/)
      p.put('tests/item.test.ts', breaking(6))
      assert.deepEqual(p.missing(), [])
      p.git('add', '.')
      assert.deepEqual(p.missing(), [], 'same answer once staged')
    })
  })
}

test('a new feature needs a requirements page, a design and a mockup for screens', (t) => {
  const p = project(t, 'vitest')
  p.put('src/Form.tsx', 'export const Form = () => (\n  <form>\n    <input name="a" />\n  </form>\n)\n')
  p.put('docs/f/spec.md', spec('new feature'))
  let m = p.missing()
  has(m, /prd\.md/)
  has(m, /design\.md/)
  has(m, /Mockup/)
  p.put('docs/f/prd.md', 'x')
  p.put('docs/f/design.md', 'x')
  p.put('docs/f/spec.md', `${spec('new feature')}Mockup: docs/f/nothere.html\n`)
  m = p.missing()
  has(m, /Mockup/)
  assert.ok(!m.some((x) => /needs (prd|design)\.md/.test(x)), JSON.stringify(m))
  p.put('docs/f/mockup.html', '<p>')
  p.put('docs/f/spec.md', `${spec('new feature')}Mockup: docs/f/mockup.html\n`)
  assert.ok(!p.missing().some((x) => /Mockup/.test(x)))
})

test('free: no changes, docs, styles, deletions and tiny fixes; not free: new files and server code', (t) => {
  const p = project(t, 'vitest')
  assert.deepEqual(p.missing(), [], 'nothing staged or changed')
  p.put('docs/a.md', 'x')
  p.put('a.css', 'x')
  assert.deepEqual(p.missing(), [])
  p.put('src/label.ts', 'export const label = "Sve"\n')
  has(p.missing(), /No spec/) // new file
  p.put('app/api/item/route.ts', route)
  p.git('add', '.')
  p.git('commit', '-qm', 'base')
  p.put('src/label.ts', 'export const label = "Save"\n')
  assert.deepEqual(p.missing(), [], 'typo')
  p.put('src/label.ts', 'export const label = "Save"\nconst a = 1\nconst b = 2\nconst c = 3\n')
  has(p.missing(), /No spec/)
  fs.rmSync(path.join(p.dir, 'src/label.ts'))
  assert.deepEqual(p.missing(), [], 'deletion')
  p.put('app/api/item/route.ts', route.replace('a + b', 'a - b'))
  has(p.missing(), /No spec/) // one line, but server code
})

test('what counts as a form or server code', (t) => {
  const p = project(t, 'vitest')
  p.put('src/types.ts', 'const a: Array<Input> = []\nawait api.post("/x")\n\n\n')
  assert.ok(!p.missing().some((x) => /@break|Create, read/.test(x)), 'a type and a client call are not forms')
  p.put('app/docs/route.ts', route) // a page called "docs" or "test" is still part of the app
  has(p.missing(), /@break/)
})

test('file names with spaces and quotes are handled as names, never as commands', (t) => {
  const p = project(t, 'vitest', { folder: "my app's $(folder)" })
  const name = "odd name's `x` & $(echo y) [1]"
  p.put(`app/api/${name}/route.ts`, route)
  p.put('docs/x y/spec.md', spec())
  p.put('docs/x y/s.feature', story)
  p.put("tests/it's a test.test.ts", breaking(6, 'passed', `../app/api/${name}/route`))
  assert.deepEqual(p.missing(), [])
})

test('no supported test runner: explains, still asks for documents, never blocks forever', (t) => {
  const p = project(t, '')
  p.put('app/api/item/route.ts', route)
  has(p.missing(), /No spec/)
  p.put('docs/item/spec.md', spec())
  p.put('docs/item/item.feature', story)
  assert.deepEqual(p.missing(), [])
  assert.match(p.note(), /NOT checked/)
})

test('not a Node project, and not a git project', (t) => {
  const p = project(t, undefined)
  p.put('main.js', 'a\nb\nc\nd\n')
  assert.deepEqual(p.missing(), [])
  assert.match(p.note(), /nothing checked/)
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-plain-'))
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }))
  assert.deepEqual(check(plain), { missing: [], note: undefined })
})

test('the first commit of a project is free', (t) => {
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-new-'))
  t.after(() => fs.rmSync(fresh, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q'], { cwd: fresh })
  fs.writeFileSync(path.join(fresh, 'a.js'), 'x')
  assert.deepEqual(check(fresh).missing, [])
})

test('a runner that is listed but not installed says so', (t) => {
  const p = project(t, 'jest')
  fs.rmSync(path.join(p.dir, 'node_modules'), { recursive: true })
  p.put('app/api/item/route.ts', route)
  p.put('docs/item/spec.md', spec())
  p.put('docs/item/item.feature', story)
  p.put('tests/item.test.ts', breaking(6))
  has(p.missing(), /npm install/)
})

const hook = (input, cwd) => spawnSync(process.execPath, [CHECK], { cwd, input, encoding: 'utf8' })
const bash = (command, cwd) => hook(JSON.stringify({ cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }), cwd)

test('as a hook: exit 2 refuses a commit and leaves other commands alone', (t) => {
  const p = project(t, 'vitest')
  p.put('app/api/item/route.ts', route)
  const dir = p.dir.replace(/\\/g, '/')
  const refused = bash('git add . && git commit -m "x"', p.dir)
  assert.equal(refused.status, 2)
  assert.match(refused.stderr, /not ready yet[\s\S]*your own terminal/)
  assert.equal(bash(`git -C "${dir}" commit -m x`, os.tmpdir()).status, 2)
  assert.equal(bash(`cd "${dir}"; git commit -m x`, os.tmpdir()).status, 2)
  assert.equal(bash('git status && git log --grep commit', p.dir).status, 0)
  assert.equal(bash('npm test', p.dir).status, 0)
})

test('as a hook: a broken check says so; only commits are blocked', (t) => {
  const p = project(t, 'vitest')
  p.put('package.json', '{ not json')
  p.put('a.js', 'a\n')
  const crashed = bash('git commit -m x', p.dir)
  assert.equal(crashed.status, 2)
  assert.match(crashed.stderr, /check itself failed[\s\S]*package\.json/)
  assert.equal(hook('garbage git commit', p.dir).status, 2)
  assert.equal(hook('garbage', p.dir).status, 1)
})

test('finds the folder of each way to commit', () => {
  const here = path.resolve(os.tmpdir())
  const parent = path.dirname(here)
  const name = path.basename(here)
  assert.deepEqual(commitFolders(`git -c user.name="a b" -C "${here}" commit --amend`, parent), [here])
  assert.deepEqual(commitFolders(`cd ${name} && git --no-pager commit`, parent), [here])
  assert.deepEqual(commitFolders('git -C "$NOPE" commit', here), [here])
  assert.deepEqual(commitFolders('git commit-tree x; git log --grep commit', here), [])
})
