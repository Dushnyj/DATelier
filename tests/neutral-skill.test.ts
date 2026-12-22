import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import {
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const wide = (text: string) => ({ text, mode: 'u' as const, terminated: true })

// Original legacy Python decoder + Scryde DDF l2disasm/l2asm roundtrips,
// verified independent of the application's decoder, including float bits.
const fixtures = [
  [
    'skillgrp',
    'skillgrp.dat',
    73049,
    9859183,
    'GamekitData413',
    '331c2bc1fa49a9aa94116dfeabf307095a8e1d8f5f46557763c3b39a0f51139f',
  ],
  [
    'skillsoundgrp',
    'skillsoundgrp.dat',
    6036,
    3819023,
    'GamekitData413',
    '43398c332244f49dd2355012bb508ac8dc883abfabf7f939a4178ecaeafa7880',
  ],
  [
    'skillsoundsource',
    'skillsoundsource.dat',
    5086,
    203457,
    'Lineage2Ver413',
    'cfa1ac5a3f335052c5c2a626b5cab72fd1ccd44d93526b0d2f3accc146ccddb8',
  ],
  [
    'mobskillanimgrp',
    'mobskillanimgrp.dat',
    10545,
    952379,
    'GamekitData413',
    'aa67be91e5a4484ac5bc362ce080e7051f1006284edc02ca905278eb4200024a',
  ],
  [
    'musicinfo',
    'musicinfo.dat',
    539,
    36729,
    'Lineage2Ver413',
    '26abe1390a162e8e41f673b7b0802f8b52838cce13a04061c837a511353738e2',
  ],
  [
    'shortcutalias',
    'shortcutalias.dat',
    226,
    8106,
    'Lineage2Ver413',
    '47ddd03cdc8080f5c4f931687d0741fbcdc80937cd7a177d3c9575a127dd8a21',
  ],
  [
    'entereventgrp',
    'EnterEventgrp.dat',
    1584,
    169315,
    'Lineage2Ver413',
    '096dacbbf662d2f9e2d07d0c95db23e9fa49f016697744c946c4bb5df1aaf733',
  ],
] as const

for (const [profile, filename, count, size, crc, hash] of fixtures) {
  fixtureTest(`${filename}: exact original payload, typed rows and editable document exports`, async () => {
    const raw = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + filename)
    const { payload, crcProfile } = await decodeGamekit413WithProfile(raw)
    assert.equal(crcProfile, crc)
    assert.equal(payload.length, size)
    assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
    assert.equal(getStructuredProfile(profile).filename, filename)
    assert.equal(getStructuredProfile(profile).crcProfile, crc)
    assert.equal(profileForFilename(filename.toUpperCase()), profile)
    assert.ok(originalNames.some((name) => name.toLowerCase() === filename.toLowerCase()))
    const doc = await parseDocument(filename, raw, t)
    assert.ok(isStructuredDocument(doc))
    assert.equal(doc.profile, profile)
    assert.equal(doc.crcProfile, crc)
    assert.equal(doc.rows.length, count)
    assert.equal(new Set(doc.rows.map((r) => r.id)).size, count)
    assert.deepEqual(writeStructuredTable(doc.rows, profile, t), payload)
    assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), raw)

    let rows = [doc.rows[0]]
    let patch: StructuredRow['values']
    switch (profile) {
      case 'skillgrp':
        assert.equal(rows[0].id, '1:1')
        assert.equal(rows[0].values.animation, 'Mix05')
        assert.equal(rows[0].values.icon, 'icon.skill0001')
        assert.equal(doc.rows.at(-1)?.values.cast_range, -1)
        patch = {
          cast_range: -7,
          hit_time: { bits: 0x7fa12345 },
          animation: 'Animation.Test',
          enchant_icon: wide('Проверка'),
        }
        break
      case 'skillsoundgrp': {
        assert.equal(rows[0].values.spelleffect_sound_1, 'SkillSound4.fatal_strike_cast')
        // The two records for 8:1 are identical on disk. Editing one must
        // never replace, collapse or move the other occurrence.
        rows = doc.rows.filter((row) => row.values.skill_id === 8 && row.values.skill_level === 1)
        assert.equal(rows.length, 2)
        assert.deepEqual(
          rows.map((row) => row.id),
          ['8:1:1', '8:1:2'],
        )
        assert.deepEqual({ ...rows[0].values, occurrence: 2 }, rows[1].values)
        patch = { spelleffect_sound_1: 'SkillSound.Test', sound_vol: { bits: 0x80000000 } }
        break
      }
      case 'skillsoundsource':
        assert.deepEqual(rows[0].values.source_values, [1, 2, 2, 1, 2, 2, 1, 2, 2])
        patch = { source_values: [0xffffffff, 2, 2, 1, 2, 2, 1, 2, 2] }
        assert.throws(() =>
          validateStructuredRows(
            [{ ...rows[0], values: { ...rows[0].values, source_values: [1, 2] } }],
            profile,
            t,
          ),
        )
        break
      case 'mobskillanimgrp': {
        rows = doc.rows.filter((row) => row.values.npc_id === 30000 && row.values.skill_id === 5198)
        assert.ok(rows.length > 1)
        assert.deepEqual(
          rows.map((row) => row.values.occurrence),
          rows.map((_, i) => i + 1),
        )
        patch = { seq_name: 'spatk_test', npc_name: wide('Тестовый NPC') }
        break
      }
      case 'musicinfo':
        assert.deepEqual(rows[0].values.str, ['INTRO', 'OUTRO', 'S20_F'])
        patch = { str: ['INTRO', 'S20_F', 'Music.Test', 'Music.Test2'] }
        break
      case 'shortcutalias':
        assert.equal(rows[0].values.sysString, 4286)
        patch = { sCommand: wide('TestCommand Аргумент'), sysMsg: 12345 }
        break
      case 'entereventgrp':
        assert.equal(rows[0].values.effect_name, 'GamekitEffect.e_u011_b')
        assert.equal(rows[0].values.UNK_0, 0)
        patch = {
          effect_name: 'GamekitEffect.Test',
          skill_sound: wide('Проверка'),
          sound_rad: { bits: 0x80000000 },
        }
        break
    }
    const edited = rows.map((row, i) => (i ? row : { ...row, values: { ...row.values, ...patch } }))
    const differences = diffStructured(rows, edited, structuredGroups(profile), profile)
    assert.equal(differences.length, 1)
    assert.equal(differences[0].id, edited[0].id)
    assert.deepEqual(mergeStructured(rows, differences, profile), edited)
    const plain = writeStructuredTable(edited, profile, t)
    assert.deepEqual(readStructuredTable(plain, profile, t), edited)
    for (const format of ['dat', 'json', 'txt'] as const) {
      const encoded = await makeDocument({ kind: 'structured', doc, rows: edited }, format, t)
      if (format === 'dat') {
        const decoded = await decodeGamekit413WithProfile(encoded)
        assert.equal(decoded.crcProfile, crc)
        assert.deepEqual(decoded.payload, plain)
      }
      const imported = await parseDocument(format === 'dat' ? filename : 'backup.' + format, encoded, t)
      assert.ok(isStructuredDocument(imported))
      assert.equal(imported.profile, profile)
      assert.equal(imported.crcProfile, crc)
      assert.deepEqual(imported.rows, edited)
    }
  })
}
