import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareKeys } from '../src/recordComparison.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'
import { createStructuredRow, type StructuredRow, validateStructuredRows } from '../src/structuredTable.ts'
import {
  diffStructured,
  mergeStructured,
  presentStructuredDifferences,
  structuredGroups,
  structuredSearchFields,
  structuredSideDisplay,
} from '../src/structuredComparison.ts'

const t = (_ru: string, en: string) => en
const alias = (text: string, mode: 'a' | 'u' = 'a', terminated = true) => ({ text, mode, terminated })
const command = (name: string, id: number, nbr: number): StructuredRow => {
  const row = createStructuredRow('commandname', [name])
  row.values.id = id
  row.values.nbr = nbr
  return row
}
const group = (profile: StructuredProfileId, key: string) => {
  const field = getStructuredProfile(profile).fields.find((f) => f.key === key)
  assert.ok(field, profile + ': ' + key)
  return field.group
}

test('mixed numeric, compound and escaped alias keys have deterministic, natural ordering', () => {
  const keys = ['@zed', '10:1', '@%D1%8E', '2', '1:11', '@attack', '1:2', '@%20', '4294967295:4294967295']
  assert.deepEqual([...keys].sort(compareKeys), [
    '1:2',
    '1:11',
    '2',
    '10:1',
    '4294967295:4294967295',
    '@%20',
    '@attack',
    '@zed',
    '@%D1%8E',
  ])
  for (const a of keys)
    for (const b of keys) {
      assert.equal(
        Math.sign(compareKeys(a, b)),
        compareKeys(a, b) === 0 ? 0 : -Math.sign(compareKeys(b, a)),
      )
    }
})

test('command aliases sharing numeric ID and number compare independently and preserve key encoding metadata', () => {
  const short = command('a', 8, 9)
  const long = command('attack', 8, 9)
  const local = command('old', 8, 9)
  const changed = command('attack', 43, 99)
  changed.values.name = alias('attack', 'u', false)
  const newAlias = command('new', 8, 9)
  const base = [short, long, local]
  const donor = [newAlias, changed, short]
  const differences = diffStructured(base, donor, structuredGroups('commandname'), 'commandname')
  assert.deepEqual(
    differences.map((d) => d.id),
    ['@attack', '@new', '@old'],
  )
  const diff = differences.find((d) => d.id === '@attack')!
  const fields = presentStructuredDifferences(diff, 'commandname', t)
  const code = fields.find((f) => f.key === 'name')!
  assert.equal(code.base.text, 'attack')
  assert.match(code.base.detail ?? '', /Latin-1.*Present/)
  assert.match(code.other.detail ?? '', /UTF-16LE.*Absent/)
  assert.equal(fields.find((f) => f.key === 'id')?.other.text, '43')
  assert.equal(fields.find((f) => f.key === 'nbr')?.other.text, '99')
  const view = structuredSideDisplay(diff, 'base', 'commandname', t)
  assert.match(view.summary, /8/)
  assert.match(view.summary, /9/)
  assert.ok(structuredSearchFields(long).includes('8'))
  assert.ok(structuredSearchFields(long).includes('9'))
  const merged = mergeStructured(base, differences, 'commandname')
  assert.deepEqual(merged, [short, changed, local, newAlias])
  assert.equal(merged[1].id, '@attack')
  assert.strictEqual(merged[0], short)
  assert.notStrictEqual(merged[1].values.name, changed.values.name)
  validateStructuredRows(merged, 'commandname', t)
})

test('FLOAT fields distinguish signed zero, nonfinite bit payloads and negative fractional coordinates in both detail and summary', () => {
  for (const profile of ['huntingzone', 'raiddata'] as const) {
    const base = createStructuredRow(profile, [7])
    const donor = createStructuredRow(profile, [7])
    base.values.loc_x = { bits: 0 }
    donor.values.loc_x = { bits: 0x80000000 }
    base.values.loc_y = { bits: 0x7fc00001 }
    donor.values.loc_y = { bits: 0x7fc00002 }
    base.values.loc_z = { bits: 0x3fc00000 }
    donor.values.loc_z = { bits: 0xbfc00000 }
    const coords = group(profile, 'loc_x')
    const [change] = diffStructured([base], [donor], [coords], profile)
    assert.ok(change)
    const fields = presentStructuredDifferences(change, profile, t)
    const x = fields.find((f) => f.key === 'loc_x')!
    const y = fields.find((f) => f.key === 'loc_y')!
    const z = fields.find((f) => f.key === 'loc_z')!
    assert.equal(x.base.text, '0')
    assert.equal(x.other.text, '-0')
    assert.match(x.other.detail ?? '', /80000000/)
    assert.equal(y.base.text, 'NaN')
    assert.equal(y.other.text, 'NaN')
    assert.match(y.base.detail ?? '', /7FC00001/)
    assert.match(y.other.detail ?? '', /7FC00002/)
    assert.equal(z.other.text, '-1.5')
    assert.match(structuredSideDisplay(change, 'other', profile, t).summary, /7FC00002/)
    const [merged] = mergeStructured([base], [change], profile)
    assert.deepEqual(merged.values.loc_x, { bits: 0x80000000 })
    assert.deepEqual(merged.values.loc_y, { bits: 0x7fc00002 })
    assert.notStrictEqual(merged.values.loc_y, donor.values.loc_y)
    assert.equal(diffStructured([merged], [donor], [coords], profile).length, 0)
  }
})

test('action category arrays compare all signed integers, transfer their group atomically and stay detached from donor', () => {
  const base = createStructuredRow('actionname', [7])
  const donor = createStructuredRow('actionname', [7])
  base.values.c = [1, -1]
  donor.values.c = [-2147483648, 2147483647, 0]
  donor.values.category = 4
  const groupName = group('actionname', 'c')
  const [change] = diffStructured([base], [donor], [groupName], 'actionname')
  assert.ok(change)
  const field = presentStructuredDifferences(change, 'actionname', t).find((f) => f.key === 'c')!
  assert.match(field.other.text, /-2147483648/)
  assert.match(field.other.text, /2147483647/)
  assert.match(field.other.detail ?? '', /Elements: 3 · INT32/)
  const [merged] = mergeStructured([base], [change], 'actionname')
  assert.deepEqual(merged.values.c, donor.values.c)
  assert.notStrictEqual(merged.values.c, donor.values.c)
})
