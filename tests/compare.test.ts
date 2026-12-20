import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allSets, blank, changedIds, diff, merge, indexRows, missingTokens } from '../src/model.ts'
import { initial, historyReducer } from '../src/history.ts'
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
