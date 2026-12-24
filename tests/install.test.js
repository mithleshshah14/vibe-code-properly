// Every run gets a made-up home folder. Your real settings are never read or written.
'use strict'
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const INSTALL = path.join(__dirname, '..', 'install.js')

function home(t, settings) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vcp home it's "))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const config = path.join(dir, '.claude')
  const file = path.join(config, 'settings.json')
  if (settings !== undefined) { fs.mkdirSync(config); fs.writeFileSync(file, settings) }
  const env = { ...process.env, HOME: dir, USERPROFILE: dir }
  delete env.CLAUDE_CONFIG_DIR
  return {
    config,
    file,
    run: (...a) => spawnSync(process.execPath, [INSTALL, ...a], { env, encoding: 'utf8' }),
    json: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    skill: path.join(config, 'skills', 'vibe-code-properly'),
    backups: () => fs.readdirSync(config).filter((f) => f.includes('.backup-')),
  }
}
const mine = { model: 'x', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine' }] }], Stop: [] } }

test('without --yes it only shows the plan', (t) => {
  const h = home(t)
  const r = h.run()
  assert.equal(r.status, 0)
  assert.match(r.stdout, /add .*SKILL\.md[\s\S]*Nothing changed yet/)
  assert.ok(!fs.existsSync(h.config))
})

test('installs beside your settings, twice is safe, uninstall removes only its own', (t) => {
  const h = home(t, '\uFEFF' + JSON.stringify(mine))
  assert.equal(h.run('--yes').status, 0)
  assert.ok(fs.existsSync(path.join(h.skill, 'scripts', 'check.js')))
  assert.equal(h.json().hooks.PreToolUse.length, 2)
  assert.equal(h.backups().length, 1)
  assert.match(h.run('--yes').stdout, /Already installed/)
  assert.equal(h.json().hooks.PreToolUse.length, 2)
  assert.equal(h.backups().length, 1)

  // the registered command really runs
  const { command, args } = h.json().hooks.PreToolUse[1].hooks[0]
  const hooked = spawnSync(command, args, { input: '{"tool_input":{"command":"ls"}}', encoding: 'utf8' })
  assert.equal(hooked.status, 0, hooked.stderr)

  fs.writeFileSync(path.join(h.skill, 'my-notes.md'), 'keep')
  fs.appendFileSync(path.join(h.skill, 'SKILL.md'), 'my change')
  assert.match(h.run('--uninstall').stdout, /Nothing changed yet/)
  assert.equal(h.json().hooks.PreToolUse.length, 2)
  assert.equal(h.run('--uninstall', '--yes').status, 0)
  assert.deepEqual(h.json(), mine)
  assert.deepEqual(fs.readdirSync(h.skill).sort(), ['SKILL.md', 'my-notes.md'])
  assert.match(h.run('--uninstall', '--yes').stdout, /Not installed/)
})

test('a clean install and uninstall leaves no folder and no hook', (t) => {
  const h = home(t)
  h.run('--yes')
  h.run('--uninstall', '--yes')
  assert.deepEqual(h.json(), {})
  assert.ok(!fs.existsSync(h.skill))
})

test('uninstall when never installed changes nothing', (t) => {
  const h = home(t, JSON.stringify(mine))
  assert.match(h.run('--uninstall', '--yes').stdout, /Not installed/)
  assert.equal(fs.readFileSync(h.file, 'utf8'), JSON.stringify(mine))
  assert.deepEqual(h.backups(), [])
})

for (const [name, text] of [['broken JSON', '{ "a": '], ['a list', '[]'], ['odd hooks', '{"hooks":{"PreToolUse":{}}}']]) {
  test(`${name} in settings.json: stops and changes nothing`, (t) => {
    const h = home(t, text)
    for (const args of [['--yes'], ['--uninstall', '--yes']]) {
      const r = h.run(...args)
      assert.equal(r.status, 1)
      assert.match(r.stderr, /nothing was changed/)
    }
    assert.equal(fs.readFileSync(h.file, 'utf8'), text)
    assert.ok(!fs.existsSync(h.skill))
  })
}

test('an unknown option does nothing', (t) => {
  const h = home(t)
  assert.equal(h.run('--force').status, 1)
  assert.ok(!fs.existsSync(h.config))
})
