// Cross-platform environment for npm scripts (Windows and macOS/Linux alike).
// Usage: node tools/env.mjs [--cwd <dir>] KEY=value [KEY=value…] -- command [args…]
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
let cwd = process.cwd()
if (args[0] === '--cwd') {
  cwd = resolve(args[1])
  args.splice(0, 2)
}
const cut = args.indexOf('--')
if (cut < 0) {
  console.error('usage: node tools/env.mjs [--cwd dir] KEY=value … -- command [args…]')
  process.exit(2)
}
const env = { ...process.env }
for (const kv of args.slice(0, cut)) {
  const i = kv.indexOf('=')
  if (i > 0) env[kv.slice(0, i)] = kv.slice(i + 1)
}
const [cmd, ...rest] = args.slice(cut + 1)
// Real executables (node.exe, anything with a path/extension) spawn directly with
// an args array — no shell, no DEP0190. Bare npm/npx resolve to .cmd shims on
// Windows, which Node refuses to spawn without a shell; for those we build one
// properly quoted command string instead of relying on shell+array concatenation.
const needsShell = process.platform === 'win32' && !/[\\/]/.test(cmd) && !/\.(exe|com)$/i.test(cmd)
const quote = a => (/[\s"]/.test(a) ? '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"' : a)
const child = needsShell
  ? spawn([cmd, ...rest].map(quote).join(' '), { cwd, env, stdio: 'inherit', shell: true })
  : spawn(cmd, rest, { cwd, env, stdio: 'inherit' })
child.on('exit', code => process.exit(code ?? 1))
