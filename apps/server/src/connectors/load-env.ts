// Imported first by the server so apps/server/.env is in place before any module reads process.env.
import { loadEnv } from './env'

loadEnv()
