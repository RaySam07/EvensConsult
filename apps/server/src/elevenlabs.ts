// The test doctor's voice from ElevenLabs, for demos: the patient talks to a doctor who answers out loud.
// Only the doctor's own line is sent (never the patient's words or record). Off unless ELEVENLABS_API_KEY is set.
type Env = Record<string, string | undefined>

export interface ElevenVoice {
  audio: string // base64 MP3
  mime: 'audio/mpeg'
  ms: number
}

/** Sarah: mature, reassuring, confident (an ElevenLabs premade voice). */
const DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL'

export const elevenReady = (env: Env) => !!env.ELEVENLABS_API_KEY && env.DOCTOR_VOICE !== 'off'

/** The line as speech, or undefined if ElevenLabs is off, slow (over 6 s) or fails: the doctor then asks by text. */
export async function elevenSay(env: Env, text: string, fetchImpl: typeof fetch = fetch): Promise<ElevenVoice | undefined> {
  if (!elevenReady(env) || !text.trim()) return
  const voice = env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE
  // Flash is ElevenLabs' lowest-latency model: the doctor answers about as fast as a person would
  const model = env.ELEVENLABS_MODEL || 'eleven_flash_v2_5'
  const t0 = Date.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 6000)
  try {
    const res = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': env.ELEVENLABS_API_KEY!, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.8 } }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      console.error(`[voice] ElevenLabs ${res.status}: ${(await res.text()).slice(0, 160)}`)
      return
    }
    const audio = Buffer.from(await res.arrayBuffer()).toString('base64')
    return { audio, mime: 'audio/mpeg', ms: Date.now() - t0 }
  } catch (e) {
    console.error(`[voice] ElevenLabs ${ctrl.signal.aborted ? 'took too long' : (e as Error).message}`)
    return
  } finally {
    clearTimeout(timer)
  }
}
