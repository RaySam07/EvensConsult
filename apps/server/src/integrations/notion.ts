// Notion internal-integration client over raw fetch. The token is never OAuth and never enters the repo.
import type { NotePoints, VisitOutputs } from '../../../../packages/protocol/index'
import type { VisitRecord } from '../memory-core'
import { fetchJson, type FetchLike } from './http'

type Env = Record<string, string | undefined>
const VERSION = '2022-06-28'

export function notionConfigured(env: Env) {
  return !!(env.NOTION_TOKEN && env.NOTION_DATABASE_ID)
}

function text(content: string) {
  return [{ type: 'text' as const, text: { content } }]
}

function rich(content: string) {
  return { rich_text: text(content) }
}

function heading(kind: 'heading_2' | 'heading_3', content: string) {
  return { object: 'block' as const, type: kind, [kind]: { rich_text: text(content) } }
}

function para(content: string, opts: { bold?: boolean; color?: string } = {}) {
  // Notion caps one text run at 2000 characters
  const runs = content.match(/[\s\S]{1,1900}/g) ?? ['']
  return { object: 'block' as const, type: 'paragraph', paragraph: { rich_text: runs.map(r => ({ type: 'text' as const, text: { content: r }, annotations: { bold: !!opts.bold, color: opts.color ?? 'default' } })) } }
}

const divider = { object: 'block' as const, type: 'divider', divider: {} }

const arrow = (f: string) => (f === 'high' ? ' ↑' : f === 'low' ? ' ↓' : f === 'critical' ? ' !!' : '')

/** The note as the doctor reads it: reported, results, assessment with what it rests on, plan, follow-up. */
function pointBlocks(p: NotePoints, o: VisitOutputs) {
  return [
    ...(p.heard.length ? [heading('heading_2', 'Reported'), ...p.heard.map(h => bullet(h))] : []),
    ...(p.results.length ? [heading('heading_2', 'Results'), ...p.results.map(r => bullet(`${r.name} ${r.value}${arrow(r.flag)}${r.range ? `  (${r.range})` : ''}`)), ...(p.reports.length ? [para(p.reports.join(' · '), { color: 'gray' })] : [])] : []),
    ...(p.assessment.length ? [heading('heading_2', 'Assessment'), ...p.assessment.map(a => bullet(`${a.condition}${a.likelihood ? ` · ${a.likelihood}` : ''}${a.rests ? ` — ${a.rests}` : ''}`))] : []),
    heading('heading_2', 'Plan'),
    ...(p.plan.length ? p.plan.map(x => bullet(x, true)) : [bullet('For the doctor to decide')]),
    ...(o.followup ? [bullet(`Follow-up ${o.followup.label ?? o.followup.when}`, true)] : []),
    ...(p.open.length ? [para(`Still to cover: ${p.open.join(' · ')}`, { color: 'gray' })] : []),
  ]
}

function bullet(content: string, todo = false) {
  const type = todo ? 'to_do' : 'bulleted_list_item'
  return { object: 'block' as const, type, [type]: { rich_text: text(content), ...(todo ? { checked: false } : {}) } }
}

/** One line for the written record: how consent was given and when. Never names or transcript text. */
export function consentLine(consent: NonNullable<VisitOutputs['consent']>) {
  return `${consent.method === 'verbal' ? 'Verbal, doctor-confirmed' : 'Given on the patient phone'} · ${consent.at}`
}

async function notion<T>(fetchImpl: FetchLike, env: Env, path: string, init: RequestInit = {}) {
  const base = (env.NOTION_API_BASE_URL ?? 'https://api.notion.com/v1').replace(/\/$/, '')
  return fetchJson<T>(fetchImpl, `${base}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.NOTION_TOKEN}`,
      'notion-version': VERSION,
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
}

/** Upload one file (the PDF note) to Notion and return its upload id, ready to attach to a page. */
export async function uploadNotionFile(fetchImpl: FetchLike, env: Env, bytes: Uint8Array, filename: string, contentType = 'application/pdf') {
  const { data } = await notion<{ id?: string }>(fetchImpl, env, '/file_uploads', { method: 'POST', body: JSON.stringify({ mode: 'single_part', filename, content_type: contentType }) })
  if (!data.id) throw new Error('Notion gave no upload id')
  const base = (env.NOTION_API_BASE_URL ?? 'https://api.notion.com/v1').replace(/\/$/, '')
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(bytes)], { type: contentType }), filename)
  // multipart: no JSON content-type here, fetch sets the boundary itself
  const res = await fetchImpl(`${base}/file_uploads/${data.id}/send`, { method: 'POST', headers: { authorization: `Bearer ${env.NOTION_TOKEN}`, 'notion-version': VERSION }, body: form })
  if (!res.ok) throw new Error(`Notion upload ${res.status}`)
  return data.id
}

export async function createNotionVisit(fetchImpl: FetchLike, env: Env, outputs: VisitOutputs, patientName: string, pdf?: Uint8Array) {
  if (!notionConfigured(env)) throw new Error('Notion is not configured')
  const titleProp = env.NOTION_TITLE_PROPERTY ?? 'Name'
  // the PDF note rides along: attached at the top of the page, and in the table's file column when there is one
  const pdfName = `Even Consult · ${patientName} · ${new Date().toISOString().slice(0, 10)}.pdf`
  const upload = pdf ? await uploadNotionFile(fetchImpl, env, pdf, pdfName).catch(e => { console.warn(`[notion] PDF not attached: ${(e as Error).message}`); return undefined }) : undefined
  const pdfProp = env.NOTION_PDF_PROPERTY
  const body = {
    parent: { database_id: env.NOTION_DATABASE_ID },
    properties: {
      [titleProp]: { title: text(outputs.note.title) },
      Patient: rich(patientName),
      Date: { date: { start: new Date().toISOString().slice(0, 10) } },
      ...(upload && pdfProp ? { [pdfProp]: { files: [{ type: 'file_upload', file_upload: { id: upload }, name: pdfName }] } } : {}),
    },
    children: [
      // the header a clinic would expect on a note: what it is, who, when, how it was made
      { object: 'block' as const, type: 'heading_1', heading_1: { rich_text: text("Doctor's note") } },
      para(`Even Consult · ${patientName} · ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, { color: 'gray' }),
      para('Written from the consultation as it was spoken, on Even G2. Reviewed and approved by the doctor before sending.', { color: 'gray' }),
      ...(upload ? [{ object: 'block' as const, type: 'pdf', pdf: { type: 'file_upload', file_upload: { id: upload } } }] : []),
      divider,
      ...(outputs.note.points ? pointBlocks(outputs.note.points, outputs) : [
        heading('heading_2', 'Subjective'), bullet(outputs.note.soap.s),
        heading('heading_2', 'Objective'), bullet(outputs.note.soap.o),
        heading('heading_2', 'Assessment'), bullet(outputs.note.soap.a),
        heading('heading_2', 'Plan'), bullet(outputs.note.soap.p),
      ]),
      ...(outputs.note.trail?.length ? [heading('heading_3', 'How Consult reached this'), ...outputs.note.trail.map(t => bullet(t))] : []),
      ...(outputs.note.codes.length ? [heading('heading_3', 'Codes'), ...outputs.note.codes.map(c => bullet(c))] : []),
      ...(outputs.orders.length ? [heading('heading_3', 'Orders'), ...outputs.orders.map(o => bullet(o, true))] : []),
      ...(outputs.consent ? [heading('heading_3', 'Consent'), bullet(consentLine(outputs.consent))] : []),
      // the letter the patient receives, in every language it was written in
      ...(outputs.letter ? [divider, heading('heading_2', `Letter to the patient · ${outputs.letter.language}`), ...outputs.letter.body.split(/\n{2,}/).filter(Boolean).map(p => para(p))] : []),
    ],
  }
  const { data } = await notion<{ id?: string; url?: string }>(fetchImpl, env, '/pages', { method: 'POST', body: JSON.stringify(body) })
  return data
}

function plain(richText: unknown): string {
  return Array.isArray(richText) ? richText.map(x => (x as { plain_text?: string }).plain_text ?? '').join('') : ''
}

export async function readNotionLastVisit(fetchImpl: FetchLike, env: Env, patientName: string): Promise<VisitRecord | undefined> {
  if (!notionConfigured(env)) return
  const titleProp = env.NOTION_TITLE_PROPERTY ?? 'Name'
  const query = {
    filter: { property: titleProp, title: { contains: patientName } },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
    page_size: 1,
  }
  const { data } = await notion<{ results?: { id: string; created_time?: string; properties?: Record<string, { date?: { start?: string } }> }[] }>(fetchImpl, env, `/databases/${env.NOTION_DATABASE_ID}/query`, { method: 'POST', body: JSON.stringify(query) })
  const page = data.results?.[0]
  if (!page) return
  const blocks = await notion<{ results?: Record<string, unknown>[] }>(fetchImpl, env, `/blocks/${page.id}/children?page_size=100`)
  const visit: VisitRecord = { date: page.properties?.Date?.date?.start ?? page.created_time?.slice(0, 10) ?? '', said: [], obs: [], plans: [], orders: [] }
  let section = ''
  for (const b of blocks.data.results ?? []) {
    const type = String(b.type ?? '')
    if (type.startsWith('heading')) section = plain((b[type] as { rich_text?: unknown[] })?.rich_text).toLowerCase()
    else if (type === 'bulleted_list_item' || type === 'to_do') {
      const line = plain((b[type] as { rich_text?: unknown[] })?.rich_text)
      if (!line) continue
      if (section.includes('objective')) visit.obs.push(line)
      else if (section.includes('plan')) visit.plans.push(line)
      else if (type === 'to_do' || section.includes('order')) visit.orders.push(line)
      else if (!section.includes('code') && !section.includes('consent')) visit.said.push(line)
    }
  }
  return visit
}
