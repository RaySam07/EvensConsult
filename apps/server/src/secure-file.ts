// Best-effort owner-only file hardening across platforms.
// POSIX: chmod mode bits. Windows: NTFS ACLs via icacls (mode bits are meaningless there).
// Never throws: hardening failure must not break delivery, memory or audit writes.
import { chmodSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { userInfo } from 'node:os'

function icacls(target: string): void {
  try {
    const user = userInfo().username
    spawnSync('icacls', [target, '/inheritance:r', '/grant:r', `${user}:F`], { stdio: 'ignore' })
  } catch {
    // best-effort only
  }
}

export function hardenFile(path: string): void {
  if (process.platform === 'win32') return icacls(path)
  try {
    chmodSync(path, 0o600)
  } catch {
    // best-effort only
  }
}

export function hardenDir(path: string): void {
  if (process.platform === 'win32') return icacls(path)
  try {
    chmodSync(path, 0o700)
  } catch {
    // best-effort only
  }
}
