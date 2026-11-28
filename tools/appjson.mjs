// Writes the glasses network whitelist from VITE_SERVER_URL before packaging.
// Default stays localhost; no deployed URL or token is committed.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const file = resolve(root, 'apps/glasses/app.json')
const app = JSON.parse(readFileSync(file, 'utf8'))
const server = process.env.VITE_SERVER_URL || 'http://localhost:8787'
const url = new URL(server)
const httpOrigin = url.origin
const wsOrigin = `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}`
const network = app.permissions.find(p => p.name === 'network')
network.whitelist = [...new Set([httpOrigin, wsOrigin])]
writeFileSync(file, JSON.stringify(app, null, 2) + '\n')
console.log(`app.json network whitelist: ${network.whitelist.join(', ')}`)
