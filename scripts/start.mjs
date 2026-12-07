import { spawn, spawnSync } from 'node:child_process'
import { existsSync, watch } from 'node:fs'
import { config } from 'dotenv'

config({ path: '.env.local' })
config({ path: '.env' })
const args = process.argv.slice(2).filter(arg => arg !== '--')
const development = args.includes('--dev')
const implementation = args.find(arg => arg !== '--dev') || 'node'
if (!['node', 'python'].includes(implementation) || args.filter(arg => arg !== '--dev').length > 1) {
  console.error('Usage: pnpm start [node|python] (or pnpm dev [node|python])')
  process.exit(1)
}
const port = Number(process.env.PORT || 3100)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
const python = process.env.PYTHON || '.venv/bin/python'
if (implementation === 'python' && !existsSync(python) && !process.env.PYTHON) {
  throw new Error('Run python3 -m venv .venv && .venv/bin/pip install -r python_service/requirements.txt first')
}
// Only listeners on the selected TCP port are targeted, regardless of implementation.
function listeners() {
  const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' })
  if (result.error || ![0, 1].includes(result.status)) throw result.error || new Error(result.stderr)
  return [...new Set(result.stdout.trim().split(/\s+/).filter(Boolean).map(Number))]
}
for (const pid of listeners()) {
  console.log(`Stopping listener ${pid} on port ${port}`)
  try { process.kill(pid, 'SIGTERM') } catch (error) { if (error.code !== 'ESRCH') throw error }
}
for (let attempt = 0; attempt < 20 && listeners().length; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 100))
}
for (const pid of listeners()) {
  try { process.kill(pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
}
for (let attempt = 0; attempt < 20 && listeners().length; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 100))
}
if (listeners().length) throw new Error(`Port ${port} is still occupied`)
const children = []
const watchers = []
const restarting = new Set()
let restartTimer
function start(command, commandArgs) {
  const child = spawn(command, commandArgs, { stdio: 'inherit', env: { ...process.env, PORT: String(port) } })
  children.push(child)
  child.on('error', error => { console.error(error); shutdown(1) })
  child.on('exit', code => {
    if (!restarting.delete(child)) shutdown(code || 0)
  })
  return child
}
let stopping = false
function shutdown(code) {
  if (stopping) return
  stopping = true
  clearTimeout(restartTimer)
  for (const watcher of watchers) watcher.close()
  for (const child of children) child.kill('SIGTERM')
  process.exitCode = code
}
process.on('SIGINT', () => shutdown(130))
process.on('SIGTERM', () => shutdown(143))
if (implementation === 'node') {
  const backendArgs = ['--import', 'tsx', 'server/index.ts', ...(development ? [] : ['--production'])]
  let backend = start('node', backendArgs)
  if (development) {
    // Own reloads here: an externally terminated listener must also stop its watcher.
    for (const directory of ['server', 'lib', 'tools']) {
      watchers.push(watch(directory, { recursive: true }, (_event, filename) => {
        if (!filename || !/\.tsx?$/.test(filename) || stopping || restarting.size) return
        clearTimeout(restartTimer)
        restartTimer = setTimeout(() => {
          restarting.add(backend)
          backend.once('exit', () => {
            if (!stopping) backend = start('node', backendArgs)
          })
          backend.kill('SIGTERM')
        }, 100)
      }))
    }
  }
} else {
  if (development || !existsSync('dist/index.html')) {
    const build = spawnSync('node', ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' })
    if (build.status !== 0) process.exit(build.status || 1)
  }
  if (development) start('node', ['node_modules/vite/bin/vite.js', 'build', '--watch'])
  start(python, ['-m', 'uvicorn', 'python_service.app:app', '--host', process.env.HOST || '127.0.0.1', '--port', String(port), ...(development ? ['--reload', '--reload-dir', 'python_service'] : [])])
}
