import { defineConfig } from 'vitest/config'

// Tests never touch the clinic's memory on disk.
export default defineConfig({ test: { env: { MEMORY: 'off' } } })
