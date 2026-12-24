#!/usr/bin/env node
// Installs or removes vibe-code-properly for your user account. No dependencies.
//   node install.js               show what would change
//   node install.js --yes         do it
//   node install.js --uninstall   show what would be removed (add --yes to do it)
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')

const NAME = 'vibe-code-properly'
const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
const source = path.join(__dirname, 'skills', NAME)
const target = path.join(config, 'skills', NAME)
const settingsFile = path.join(config, 'settings.json')
const manifestFile = path.join(target, '.installed.json')
const script = path.join(target, 'scripts', 'check.js').replace(/\\/g, '/')

const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(path.join(dir, e.name)).map((f) => path.join(e.name, f)) : [e.name])
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isOurs = (h) => h?.command === 'node' && Array.isArray(h.args) && h.args[0] === script

function readSettings() {
  if (!fs.existsSync(settingsFile)) return {}
  let s
  try { s = JSON.parse(fs.readFileSync(settingsFile, 'utf8').replace(/^\uFEFF/, '')) } catch (e) {
    throw new Error(`${settingsFile} is not valid JSON, so nothing was changed. Fix it and run again. (${e.message})`)
  }
  const fine = isObject(s) && (s.hooks === undefined || isObject(s.hooks)) && (s.hooks?.PreToolUse === undefined || Array.isArray(s.hooks.PreToolUse))
  if (!fine) throw new Error(`${settingsFile} has an unexpected shape, so nothing was changed.`)
  return s
}

function saveSettings(settings) {
  if (fs.existsSync(settingsFile)) {
    const backup = `${settingsFile}.backup-${new Date().toISOString().replace(/[:.]/g, '-')}`
    fs.copyFileSync(settingsFile, backup)
    console.log(`Backup of your settings: ${backup}`)
  }
  fs.mkdirSync(config, { recursive: true })
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n')
}

function install(apply) {
  const settings = readSettings() // first: a broken file stops everything before any change
  const todo = files(source).map((f) => {
    const to = path.join(target, f)
    const state = !fs.existsSync(to) ? 'add' : hash(to) === hash(path.join(source, f)) ? 'same' : 'update'
    return { f, to, state }
  })
  const hooked = (settings.hooks?.PreToolUse ?? []).some((g) => g?.hooks?.some(isOurs))
  for (const t of todo.filter((t) => t.state !== 'same')) console.log(`${t.state} ${t.to}${t.state === 'update' ? ' (your copy is kept as .bak)' : ''}`)
  if (!hooked) console.log(`add the commit and database checks to ${settingsFile}`)
  if (hooked && todo.every((t) => t.state === 'same')) return console.log('Already installed. Nothing to change.')
  if (!apply) return console.log('Nothing changed yet. Run again with --yes to do this.')

  for (const t of todo) {
    if (t.state === 'same') continue
    fs.mkdirSync(path.dirname(t.to), { recursive: true })
    if (t.state === 'update') fs.copyFileSync(t.to, `${t.to}.bak`)
    fs.copyFileSync(path.join(source, t.f), t.to)
  }
  fs.writeFileSync(manifestFile, JSON.stringify(Object.fromEntries(todo.map((t) => [t.f, hash(t.to)])), null, 2))
  if (!hooked) {
    settings.hooks ??= {}
    settings.hooks.PreToolUse ??= []
    settings.hooks.PreToolUse.push({ matcher: '^(Bash|PowerShell|mcp__.*)$', hooks: [{ type: 'command', command: 'node', args: [script], timeout: 200 }] })
    saveSettings(settings)
  }
  console.log('Installed. Start a new Claude Code session.')
}

function uninstall(apply) {
  const settings = readSettings()
  const groups = settings.hooks?.PreToolUse ?? []
  const hooked = groups.some((g) => g?.hooks?.some(isOurs))
  const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {}
  const present = Object.keys(manifest).map((f) => ({ f: path.resolve(target, f), was: manifest[f] }))
    .filter((t) => t.f.startsWith(target + path.sep) && fs.existsSync(t.f))
  if (!hooked && !fs.existsSync(manifestFile)) return console.log('Not installed. Nothing to remove.')
  if (hooked) console.log(`remove the commit and database checks from ${settingsFile}`)
  for (const t of present) console.log(hash(t.f) === t.was ? `delete ${t.f}` : `keep ${t.f} (you changed it)`)
  if (!apply) return console.log('Nothing changed yet. Run again with --uninstall --yes to do this.')

  if (hooked) {
    settings.hooks.PreToolUse = groups.flatMap((g) => {
      if (!g?.hooks?.some(isOurs)) return [g]
      const rest = g.hooks.filter((h) => !isOurs(h))
      return rest.length ? [{ ...g, hooks: rest }] : []
    })
    if (!settings.hooks.PreToolUse.length) delete settings.hooks.PreToolUse
    if (!Object.keys(settings.hooks).length) delete settings.hooks
    saveSettings(settings)
  }
  for (const t of present) if (hash(t.f) === t.was) fs.rmSync(t.f)
  fs.rmSync(manifestFile, { force: true })
  // Remove folders left empty; anything you added stays.
  for (const dir of [...new Set(present.map((t) => path.dirname(t.f))), target]) {
    try { fs.rmdirSync(dir) } catch { /* not empty */ }
  }
  console.log('Removed.')
}

const args = process.argv.slice(2)
const unknown = args.filter((a) => a !== '--yes' && a !== '--uninstall')
if (unknown.length) {
  console.log('Usage: node install.js [--uninstall] [--yes]')
  process.exitCode = 1
} else {
  try { (args.includes('--uninstall') ? uninstall : install)(args.includes('--yes')) } catch (e) {
    console.error(`vibe-code-properly: ${e.message}`)
    process.exitCode = 1
  }
}
