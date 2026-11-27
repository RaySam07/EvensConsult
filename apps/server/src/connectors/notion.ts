// Notion API: the visit note as a page in the clinic's visit-notes database.
// Setup: notion.so/profile/integrations → new internal integration → copy the secret; open the database,
// ••• → Connections → add the integration; copy the database id from its URL.
import { call } from './http'
import { env } from './env'

const api = () => env('NOTION_API') || 'https://api.notion.com'
const VERSION = '2022-06-28'

export const notionReady = () => !!env('NOTION_TOKEN') && !!env('NOTION_DATABASE_ID')

function headers() {
  return { authorization: `Bearer ${env('NOTION_TOKEN')}`, 'notion-version': VERSION }
}

const text = (s: string) => [{ type: 'text', text: { content: s.slice(0, 2000) } }]

export interface NotionNote {
  title: string
  date: string // YYYY-MM-DD
  sections: { heading: string; body: string }[]
  bullets: { heading: string; items: string[] }[]
}

/** Creates the page; fills the database's title column and, when it has one, its first date column. Returns the page URL. */
export async function notionNote(n: NotionNote): Promise<string> {
  const db = env('NOTION_DATABASE_ID').replace(/-/g, '')
  const meta = await call<{ properties: Record<string, { type: string }> }>('Notion', `${api()}/v1/databases/${db}`, { headers: headers() })
  const titleProp = Object.entries(meta.properties).find(([, p]) => p.type === 'title')?.[0]
  if (!titleProp) throw new Error('Notion: the database has no title column')
  const dateProp = Object.entries(meta.properties).find(([, p]) => p.type === 'date')?.[0]
  const properties: Record<string, unknown> = { [titleProp]: { title: text(n.title) } }
  if (dateProp) properties[dateProp] = { date: { start: n.date } }
  const children = [
    ...n.sections.flatMap(s => [
      { object: 'block', type: 'heading_3', heading_3: { rich_text: text(s.heading) } },
      { object: 'block', type: 'paragraph', paragraph: { rich_text: text(s.body) } },
    ]),
    ...n.bullets.flatMap(b =>
      b.items.length
        ? [
            { object: 'block', type: 'heading_3', heading_3: { rich_text: text(b.heading) } },
            ...b.items.map(i => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: text(i) } })),
          ]
        : [],
    ),
    { object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: 'Drafted by Consult from what was said. The doctor signs it off.' }, annotations: { italic: true, color: 'gray' } }] } },
  ]
  const page = await call<{ url: string }>('Notion', `${api()}/v1/pages`, {
    method: 'POST',
    headers: headers(),
    json: { parent: { database_id: db }, properties, children },
  })
  return page.url
}
