import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  createDocument,
  parseDocument,
  isStructuredDocument,
  makeDocument,
  compatible,
  ProfileRequiredError,
} from '../src/documents.ts'
import { profileForFilename, originalNames } from '../src/profiles.ts'
import { session, workspaceReducer, snapshot, unsaved } from '../src/Workspace.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable, createStructuredRow } from '../src/structuredTable.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip
const t = (_ru: string, en: string) => en

test('registry routes four structured EN/RU families and exposes the supported originals', () => {
  assert.equal(originalNames.length, 78)
  for (const name of ['npcname', 'skillname', 'itemname', 'gametip'] as const) {
    assert.equal(profileForFilename(name + '-RU-edited.dat'), name)
    assert.ok(originalNames.includes(name + '-e.dat'))
    const doc = createDocument(name + '-ru.dat', name)
    assert.ok(isStructuredDocument(doc))
    assert.equal(doc.profile, name)
  }
})
test('structured documents round-trip typed compound keys and exact values through DAT, JSON and TSV', async () => {
  const doc = createDocument('skillname-e.dat', 'skillname')
  assert.ok(isStructuredDocument(doc))
  const rows = [
    createStructuredRow('skillname', [123, 1]),
    createStructuredRow('skillname', [123, 2]),
    createStructuredRow('skillname', [4294967295, 4294967295]),
  ]
  for (const format of ['dat', 'json', 'txt'] as const) {
    const bytes = await makeDocument({ kind: 'structured', doc, rows }, format, t)
    const parsed = await parseDocument('skillname-e-edited.' + format, bytes, t)
    assert.ok(isStructuredDocument(parsed))
    assert.equal(parsed.profile, 'skillname')
    assert.equal(parsed.container, 'Lineage2Ver413')
    assert.equal(parsed.crcProfile, undefined)
    assert.deepEqual(parsed.rows, rows)
  }
  const bytes = await makeDocument({ kind: 'structured', doc, rows }, 'dat', t)
  await assert.rejects(parseDocument('renamed.dat', bytes, t), ProfileRequiredError)
  const renamed = await parseDocument('renamed.dat', bytes, t, 'skillname')
  assert.ok(isStructuredDocument(renamed))
  assert.deepEqual(renamed.rows, rows)
  assert.equal(compatible(doc, createDocument('npcname-e.dat', 'npcname')), false)
  assert.equal(compatible(doc, createDocument('skillname-ru.dat', 'skillname')), true)
})
test('history and immutable source snapshots retain compound identity', () => {
  const doc = createDocument('skillname-e.dat', 'skillname')
  assert.ok(isStructuredDocument(doc))
  const rows = [createStructuredRow('skillname', [55, 1]), createStructuredRow('skillname', [55, 2])]
  const left = session('left', { ...doc, rows })
  const right = session('right', { ...doc, name: 'skillname-ru.dat', rows })
  let state = { active: 'left', sessions: [left, right] } as Parameters<typeof workspaceReducer>[0]
  state = workspaceReducer(state, {
    kind: 'structured-edit',
    key: 'left',
    action: { type: 'edit', id: rows[1].id, rows: [rows[1]] },
  })
  assert.equal(state.sessions[0].history.id, rows[1].id)
  assert.ok(unsaved(state.sessions[0].history))
  state = workspaceReducer(state, {
    kind: 'compare',
    key: 'left',
    donor: snapshot(right),
    origin: 'session',
  })
  assert.equal(state.sessions[0].donor?.rows.length, 2)
  state = workspaceReducer(state, { kind: 'history', key: 'left', action: { type: 'undo' } })
  assert.deepEqual(state.sessions[0].history.rows, rows)
  assert.equal(unsaved(state.sessions[0].history), false)
  state = workspaceReducer(state, { kind: 'history', key: 'left', action: { type: 'redo' } })
  assert.equal(state.sessions[0].history.rows.length, 1)
  assert.deepEqual(right.history.rows, rows)
})
fixtureTest(
  'real structured payloads route to correct schema with all rows and exact original export',
  { skip: !existsSync('fixtures/local/scryde-high-five/npcname-e.dat') },
  async () => {
    for (const [profile, count] of [
      ['npcname', 11503],
      ['skillname', 73049],
      ['itemname', 25450],
      ['gametip', 254],
    ] as const) {
      for (const l of ['e', 'ru']) {
        const name = profile + '-' + l + '.dat'
        const bytes = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
        const doc = await parseDocument(name, bytes, t)
        assert.ok(isStructuredDocument(doc))
        assert.equal(doc.rows.length, count)
        assert.equal(doc.crcProfile, 'GamekitData413')
        assert.equal(new Set(doc.rows.map((r) => r.id)).size, count)
        assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), bytes)
        const decoded = await decodeGamekit413WithProfile(bytes)
        assert.deepEqual(doc.rows, readStructuredTable(decoded.payload, profile, t))
      }
    }
  },
)
