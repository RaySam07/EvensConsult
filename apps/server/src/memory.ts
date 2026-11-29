// Node memory store: what Consult keeps between visits, on the clinic's own machine.
//   patients/<id>.json  every closed visit: what was said, the plan, vitals, what changed
//   doctor.json         how this doctor works: fixes they taught, their words, how they handle suggestions
// Audio is never kept. A visit is written only when the doctor closes it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hardenFile } from './secure-file'
import { dirname, resolve } from 'node:path'
import { repoRoot } from './engine/rules'
import { InMemoryStore, blankDoctor, seededPatient, type DoctorMemory, type MemoryStore, type PatientMemory, type Person, type VisitRecord } from './memory-core'

export type { DoctorMemory, MemoryStore, PatientMemory, Person, RuleHabit, VisitRecord } from './memory-core'
export { InMemoryStore, shortDate } from './memory-core'

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(data, null, 2), { mode: 0o600 })
  hardenFile(path)
}

export class Memory extends InMemoryStore implements MemoryStore {
  readonly dir: string
  readonly enabled: boolean

  constructor(dir = process.env.MEMORY_DIR ?? resolve(repoRoot, '.local/memory'), enabled = process.env.MEMORY !== 'off') {
    super()
    this.enabled = enabled
    this.dir = dir
    this.doctor = this.enabled ? readJson<DoctorMemory>(resolve(dir, 'doctor.json'), blankDoctor()) : blankDoctor()
    this.folks = this.enabled ? readJson<Person[]>(resolve(dir, 'people.json'), []) : []
  }

  protected override savePeople() {
    if (this.enabled) writeJson(resolve(this.dir, 'people.json'), this.folks)
  }

  override patient(id: string): PatientMemory {
    let p = this.patients.get(id)
    if (p) return p
    const file = resolve(this.dir, 'patients', `${id}.json`)
    p = this.enabled && existsSync(file) ? readJson<PatientMemory>(file, seededPatient(id)) : seededPatient(id)
    this.patients.set(id, p)
    return p
  }

  override addVisit(id: string, v: VisitRecord) {
    super.addVisit(id, v)
    if (this.enabled) writeJson(resolve(this.dir, 'patients', `${id}.json`), this.patient(id))
  }

  override saveDoctor() {
    if (this.enabled) writeJson(resolve(this.dir, 'doctor.json'), this.doctor)
  }
}
