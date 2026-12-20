import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  allSets,
  blank,
  changedIds,
  diff,
  merge,
  indexRows,
  missingTokens,
  fields,
  sets,
} from '../src/model.ts'
import { initial, historyReducer } from '../src/history.ts'
import { session, workspaceReducer } from '../src/Workspace.ts'
const a = { ...blank(1), message: 'Привет, $c1! $s2 $s2', duration: 3, opacity: 60 }
const b = { ...blank(2), group: 701 },
  c = { ...a, message: 'Hello, $c1! $s2', duration: 57, colorB: 51 },
  d = blank(3)
test('match by ID, preserve local records, selectively copy fields and append full donor-only rows', () => {
  const ds = diff([b, a], [d, c], ['chat'])
  assert.deepEqual(
    ds.map((x) => x.id),
    [1, 2, 3],
  )
  const result = merge([b, a], ds)
  assert.deepEqual(result, [b, { ...a, message: c.message }, d])
  assert.equal(result[1].duration, 3)
  assert.deepEqual(merge([b, a], diff([b, a], [d, c], allSets)), [b, c, d])
  assert.equal(diff([b, a], [a, b], allSets).length, 0)
  assert.deepEqual(missingTokens(a, c), ['$s2'])
  assert.equal(changedIds([c, d], indexRows([a, b])).count, 3)
})
test('history coalesces typing but preserves export boundary, undo and redo', () => {
  const h = initial([a, b])
  const typing = historyReducer(h, { type: 'edit', group: 'chat', rows: [c, b], id: 1, time: 60 })
  const next = historyReducer(typing, {
    type: 'edit',
    group: 'chat',
    rows: [{ ...c, message: 'abc' }, b],
    id: 1,
    time: 165,
  })
  assert.equal(next.past.length, 1)
  const saved = historyReducer(next, { type: 'save' })
  const again = historyReducer(saved, { type: 'edit', group: 'chat', rows: [c, b], id: 1, time: 167 })
  const undo = historyReducer(again, { type: 'undo' })
  assert.equal(undo.rows, saved.rows)
  assert.equal(historyReducer(undo, { type: 'redo' }).rows, again.rows)
  assert.equal(historyReducer(undo, { type: 'edit', rows: [d], id: 3 }).future.length, 0)
})

test('comparison groups cover every SystemMsg field exactly once and keep unrelated values intact', () => {
  const grouped = allSets.flatMap((name) => [...sets[name]])
  assert.equal(new Set(grouped).size, grouped.length)
  assert.deepEqual(new Set(grouped), new Set(fields.filter((name) => name !== 'id')))
  const base = { ...blank(42), message: 'Русский текст', messageMode: 'u' as const }
  const donor = {
    ...base,
    message: 'English text',
    messageMode: 'a' as const,
    speed: 11,
    position: 7,
    opacity: 128,
  }
  const differences = diff([base], [donor], allSets)
  assert.deepEqual(differences[0].changes, ['chat', 'screen', 'paint'])
  const formatted = merge([base], diff([base], [donor], ['screen', 'paint']))
  assert.deepEqual(formatted, [{ ...base, speed: 11, position: 7, opacity: 128 }])
  assert.equal(donor.message, 'English text')
  assert.equal(base.message, 'Русский текст')
})

test('comparison source is attached only to its working session and records provenance', () => {
  const left = session('file-1', {
    name: 'systemmsg-ru.dat',
    layout: 'Interlude',
    format: 'dat',
    rows: [a],
  })
  const right = session('file-2', {
    name: 'systemmsg-ru.dat',
    layout: 'Interlude',
    format: 'dat',
    rows: [b],
  })
  const state = { active: left.key, sessions: [left, right] }
  const snapshot = { ...right.file, rows: right.history.rows.map((r) => ({ ...r })) }
  const updated = workspaceReducer(state, {
    kind: 'compare',
    key: left.key,
    donor: snapshot,
    origin: 'session',
  })
  assert.equal(updated.active, left.key)
  assert.equal(updated.sessions[0].donorOrigin, 'session')
  assert.deepEqual(updated.sessions[0].donor?.rows, [b])
  assert.equal(updated.sessions[0].history, left.history)
  assert.equal(updated.sessions[1], right)
})

test('comparison ignores compatibility-only fields and transfers only serialized fields for the active layout', () => {
  const base = blank(1)
  const extendedModes = { ...base, screenParamMode: 'u' as const, gfxSubMessageMode: 'u' as const }
  assert.deepEqual(diff([base], [extendedModes], allSets, 'Interlude'), [])
  assert.deepEqual(diff([base], [extendedModes], allSets, 'TheSourceOfFlame')[0].changes, ['screen'])
  const numericallyStored = { ...base, itemSoundMode: 'u' as const, sysMsgRefMode: 'u' as const }
  assert.deepEqual(diff([base], [numericallyStored], allSets, 'TheSourceOfFlame'), [])
  const donor = { ...extendedModes, speed: 11 }
  const changes = diff([base], [donor], allSets, 'Interlude')
  assert.deepEqual(merge([base], changes, 'Interlude'), [{ ...base, speed: 11 }])
})
