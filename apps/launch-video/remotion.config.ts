import { existsSync } from 'node:fs'
import { Config } from '@remotion/cli/config'

Config.setEntryPoint('src/index.ts')
Config.setVideoImageFormat('jpeg')
Config.setJpegQuality(95)
Config.setCodec('h264')
Config.setCrf(18)
Config.setPixelFormat('yuv420p')
Config.setAudioBitrate('320k')

// Use the Chrome already on this computer when there is one, instead of downloading a headless shell.
const chrome = process.env.REMOTION_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
if (existsSync(chrome)) Config.setBrowserExecutable(chrome)
