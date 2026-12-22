import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import { getStructuredProfile, isStructuredProfile } from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  normalizeStructuredOrdinals,
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'
const t = (_ru: string, en: string) => en

test('all 78 supported filenames have exact case-insensitive routing, including neutral filenames and Recipe-c projects', () => {
  const records: { name: string }[] = JSON.parse(
    readFileSync(new URL('./fixtures/library-catalog.json', import.meta.url), 'utf8'),
  )
  const files = records.map((record) => record.name)
  assert.deepEqual([...originalNames].sort(), files.map((name) => name.toLowerCase()).sort())
  for (const filename of files) {
    const profile = profileForFilename(filename)
    assert.ok(profile)
    assert.equal(profileForFilename(filename.toUpperCase()), profile)
    assert.equal(profileForFilename(filename.replace(/\.dat$/i, '-edited.json')), profile)
    if (!/-[er][u]?\.dat$/i.test(filename) && isStructuredProfile(profile))
      assert.equal(getStructuredProfile(profile).filename, filename)
  }
  assert.equal(profileForFilename('not_supported.dat'), undefined)
})

for (const profile of ['skillsoundgrp', 'mobskillanimgrp'] as const) {
  test(`${profile}: occurrence numbers are derived, preserving physical records on append/delete and compare`, () => {
    const a = createStructuredRow(profile, [8, 1])
    const b = createStructuredRow(profile, [8, 1], a, [a])
    const c = createStructuredRow(profile, [8, 1], b, [a, b])
    assert.deepEqual([a.id, b.id, c.id], ['8:1:1', '8:1:2', '8:1:3'])
    const field = profile === 'skillsoundgrp' ? 'spelleffect_sound_1' : 'seq_name'
    b.values[field] = 'B'
    c.values[field] = 'C'
    assert.throws(() => validateStructuredRows([a, c], profile, t), /occurrence/)
    const rows = normalizeStructuredOrdinals(profile, [a, c])
    assert.deepEqual(
      rows.map((row) => row.id),
      ['8:1:1', '8:1:2'],
    )
    assert.equal(rows[1].values[field], 'C')
    assert.deepEqual(readStructuredTable(writeStructuredTable(rows, profile, t), profile, t), rows)
    const diffs = diffStructured(rows, [a, b, c], structuredGroups(profile), profile)
    assert.deepEqual(mergeStructured(rows, diffs, profile), [a, b, c])
  })
}
