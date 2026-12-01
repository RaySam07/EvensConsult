// Voices the film script with ElevenLabs: doctor (Sarah) and patient (Will), one MP3 per line.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
const dir = process.argv[2]
const env = Object.fromEntries(readFileSync(new URL('../../apps/server/.env', import.meta.url), 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
const script = JSON.parse(readFileSync(`${dir}/script.json`, 'utf8'))
mkdirSync(`${dir}/lines`, { recursive: true })
let n = 0
for (const [who, text] of script.lines) {
  const out = `${dir}/lines/${String(n).padStart(2, '0')}-${who}.mp3`
  const key = `${dir}/lines/${String(n).padStart(2, '0')}.txt`
  n++
  if (existsSync(out) && existsSync(key) && readFileSync(key, 'utf8') === text) continue
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${script.voices[who]}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: 'eleven_v3', voice_settings: { stability: 0.5 } }),
  })
  if (!r.ok) { console.log('fail', n, r.status, (await r.text()).slice(0, 200)); process.exit(1) }
  writeFileSync(out, Buffer.from(await r.arrayBuffer()))
  writeFileSync(key, text)
  console.log('voiced', n, who)
}
