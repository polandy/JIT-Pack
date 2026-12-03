import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import type { Mutation, MutationOp, PullChange } from '@/api/types'
import { TABLE, type SyncTable } from '@/api/tables'
import { mealFeatureStore } from '@/meals/store'
import { plannerFeatureStore } from '@/planner/store'
import { shoppingFeatureStore } from '@/shopping/store'
import { useMasterStore } from '@/stores/masterStore'
import { useTripStore } from '@/stores/tripStore'
import { cascadeChanges } from '../cascade'
import { changesOf } from '../optimistic'
import { storeFor } from '../routing'
import { applyChangesToSinks, currentRowIn, holdsTable, removeCascading } from '../sinks'
import type { SyncRow } from '../tableRegistry'
import { createWriteFunnel, paintOf } from '../writeFunnel'

/** The Go store's conformance corpus (dev-docs/conformance-corpus.md), run through Local Mode's stores and write funnel. */
// Vitest's root is client/, so the corpus is one level up; a move fails here with the path it looked for.
const CORPUS = resolve(process.cwd(), '../internal/store/testdata/conformance')

interface CorpusRow {
  table: string
  id: string
  row: SyncRow | null
}

interface CorpusMutation {
  op: MutationOp
  table: string
  id: string
  fields?: SyncRow
  hlc: string
}

interface CorpusCase {
  name: string
  spec: string
  only?: 'go'
  why?: string
  rows: CorpusRow[]
  mutations: CorpusMutation[]
  expect: CorpusRow[]
}

function corpus(): [string, CorpusCase[]][] {
  return readdirSync(CORPUS)
    .filter((file) => file.endsWith('.json'))
    .map((file) => [
      file,
      (JSON.parse(readFileSync(resolve(CORPUS, file), 'utf8')) as { cases: CorpusCase[] }).cases,
    ])
}

/** SQLite holds a boolean as 0 or 1, so the corpus's `true` and a codec's `1` are one value. */
const comparable = (v: unknown) => (typeof v === 'boolean' ? Number(v) : v)

/** The device a case runs on: every store, and the orchestrator's routing between them. */
function device() {
  setActivePinia(createPinia())
  const tripStore = useTripStore()
  const masterStore = useMasterStore()
  const features = [shoppingFeatureStore(), plannerFeatureStore(), mealFeatureStore()]
  const currentRow = (table: string, id: string): SyncRow | undefined => {
    const owner = storeFor(table)
    if (owner === 'trip') return tripStore.currentRow(table, id)
    if (owner === 'master') return masterStore.currentRow(table, id)
    const feature = features.find((f) => holdsTable(f, table))
    return feature && currentRowIn(feature.sinks, table, id)
  }
  const paint = (changes: PullChange[]) => {
    for (const change of changes) {
      expect(storeFor(change.table), `no client store holds ${change.table}`).not.toBeNull()
      const owner = storeFor(change.table)
      if (owner === 'trip') tripStore.applyChanges([change])
      else if (owner === 'master') masterStore.applyChanges([change])
      else applyChangesToSinks(features.find((f) => holdsTable(f, change.table))!.sinks, [change])
      if (change.table === TABLE.trips && change.deleted) {
        features.forEach((f) => removeCascading(f.sinks, TABLE.trips, change.id))
      }
    }
  }
  const funnel = createWriteFunnel({ currentRow, paint, queue: () => {} })
  const stores = [tripStore, masterStore, ...features]
  return { currentRow, paint, funnel, stores }
}

function run(c: CorpusCase) {
  const dev = device()
  dev.paint(c.rows.map(({ table, id, row }) => ({ seq: 1, table, id, deleted: false, row })))
  c.mutations.forEach((m, i) => {
    const mutation: Mutation = { mutation_id: `conformance-${i}`, ...m }
    if (m.op !== 'delete') {
      dev.funnel.queueWrites(mutation)
      return
    }
    const cascade = cascadeChanges(m.table as SyncTable, m.id, ...dev.stores)
    const tombstone = changesOf(paintOf(mutation, undefined))
    dev.funnel.queueWrites({ mutation, optimistic: [...cascade, ...tombstone] })
  })
  return dev
}

describe('the conformance corpus in Local Mode', () => {
  for (const [file, cases] of corpus()) {
    describe(file, () => {
      for (const c of cases) {
        if (c.only === 'go') {
          it(`${c.name} (${c.spec}) is skipped only with a reason`, () => {
            expect(c.why, `${c.name} is Go-only without a why`).toBeTruthy()
          })
          continue
        }
        it(`${c.name} (${c.spec})`, () => {
          const { currentRow } = run(c)
          for (const want of c.expect) {
            const got = currentRow(want.table, want.id)
            if (want.row === null) {
              expect(got, `${want.table}/${want.id} survived`).toBeUndefined()
              continue
            }
            expect(got, `${want.table}/${want.id} is gone`).toBeDefined()
            for (const [col, value] of Object.entries(want.row)) {
              expect(comparable(got![col]), `${want.table}/${want.id}.${col}`).toEqual(
                comparable(value),
              )
            }
          }
        })
      }
    })
  }
})
