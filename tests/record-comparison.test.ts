import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  compareRecords,
  mergeRecords,
  indexRecords,
  recordChanges,
  compareKeys,
  compareRecordsBy,
  mergeRecordsBy,
} from '../src/recordComparison.ts'

const sample = (id: string, value: string) => ({ id, value })
const field = () => ['value'] as const

test('canonical compound uint32 keys match and sort numerically without collisions', () => {
  const base = [
    sample('4294967295:4294967295', 'maximum'),
    sample('1:5', 'keep'),
    sample('1:10', 'old'),
    sample('2:1', 'only base'),
  ]
  const donor = [
    sample('1:5', 'keep'),
    sample('10:1', 'new'),
    sample('4294967295:4294967295', 'updated'),
    sample('1:10', 'new'),
  ]
  const diff = compareRecords(base, donor, ['text'], field)
  assert.deepEqual(
    diff.map((d) => d.id),
    ['1:10', '2:1', '10:1', '4294967295:4294967295'],
  )
  assert.deepEqual(mergeRecords(base, diff, field), [donor[2], base[1], donor[3], base[3], donor[1]])
  assert.equal(compareKeys('1:2', '1:10'), -8)
  assert.ok(compareKeys('1:10', '11:1') < 0)
  const baseline = indexRecords(base)
  const changes = recordChanges(donor, baseline, (a, b) => a.value === b?.value)
  assert.deepEqual([...changes.ids], ['10:1', '4294967295:4294967295', '1:10'])
  assert.equal(changes.count, 4)
  const forNumbers = compareRecords(
    [{ id: 2, value: 'a' }],
    [
      { id: 2, value: 'b' },
      { id: 10, value: 'c' },
    ],
    ['text'],
    field,
  )
  const numberId: number = forNumbers[0].id
  assert.equal(numberId, 2)
})

test('generic matching and transfer support nested schema values without changing unrelated fields', () => {
  const base = [
    { id: '1:2', values: { count: 2, list: ['10', '20'], name: 'old' } },
    { id: '1:3', values: { count: 0, list: [], name: 'local only' } },
  ]
  const donor = [
    { id: '1:2', values: { count: 1, list: ['30'], name: 'new' } },
    { id: '2:1', values: { count: 2, list: ['40', '50'], name: 'source only' } },
  ]
  const diffs = compareRecordsBy(
    base,
    donor,
    ['set'],
    (a, b) =>
      a.values.count === b.values.count && JSON.stringify(a.values.list) === JSON.stringify(b.values.list),
  )
  const output = mergeRecordsBy(
    base,
    diffs,
    (a, b) => ({ ...a, values: { ...a.values, count: b.values.count, list: [...b.values.list] } }),
    (row) => structuredClone(row),
  )
  assert.deepEqual(output[0].values, { count: 1, list: ['30'], name: 'old' })
  assert.strictEqual(output[1], base[1])
  assert.deepEqual(output[2], donor[1])
  assert.notStrictEqual(output[2].values.list, donor[1].values.list)
})
