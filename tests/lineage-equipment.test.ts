import { hasLocalDatFixtures } from './localFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { decodeLineage413, isLineage413 } from '../src/lineage413.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import {
  getStructuredProfile,
  type StructuredProfileId,
  type StructuredValue,
} from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  floatToBits,
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { patchStructuredRecord } from '../src/structuredEditing.ts'
import {
  diffStructured,
  mergeStructured,
  presentStructuredDifferences,
  structuredGroups,
} from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const sha = (payload: Uint8Array) => createHash('sha256').update(payload).digest('hex')

// Original full decompressed payloads independently verified via legacy DDF
// disassembly/reassembly. Npcgrp uses the observed UNICODE icon resource.
const fixtures = [
  [
    'armorgrp',
    'armorgrp.dat',
    6664,
    24884769,
    '408b91367a95cf8672735a65074fba274ac7d064b61ff03dc2284a2bfe313956',
  ],
  [
    'weapongrp',
    'weapongrp.dat',
    5887,
    6851273,
    'e1b0b09326176c34e5c4777c15696e7e8e965328009831169165db2d394c18ef',
  ],
  [
    'npcgrp',
    'Npcgrp.dat',
    11503,
    10634604,
    'b5cec950c0c163a78e07334c440b19ef12c1886f2f8e3dbec852d1aed03e747a',
  ],
] as const

const asArray = (value: StructuredValue) => {
  assert.ok(Array.isArray(value))
  return value
}

function editRows(profile: StructuredProfileId, rows: StructuredRow[]) {
  const map = new Map(rows.map((row) => [row.id, row]))
  const edit = (row: StructuredRow, patch: Partial<StructuredRow['values']>) => {
    const next = patchStructuredRecord(profile, row, patch, map, t)
    map.set(next.id, next)
    return next
  }
  switch (profile) {
    case 'armorgrp': {
      const row = rows[0],
        v = row.values
      assert.equal(row.id, '21')
      assert.equal(v.tag, 1)
      assert.equal(v.drop_mesh1, 'dropitems.drop_mfighter_m001_t02_u_m00')
      assert.equal(asArray(v.icon)[0], 'icon.armor_t02_u_i00')
      assert.deepEqual(v.m_HumnFigh_mesh, ['Fighter.MFighter_m001_u'])
      assert.deepEqual(v.m_HumnFigh_add_mesh, [['', 0, 255]])
      edit(row, {
        m_HumnFigh_add_mesh: [...asArray(v.m_HumnFigh_add_mesh), ['DATelier.Mesh', 123, 45]],
        m_HumnFigh_add_texture: [...asArray(v.m_HumnFigh_add_texture), 'DATelier.Texture'],
        m_HumnFigh_add_textext: 'DATelier.TexText',
        f_DarkElf_mesh: [...asArray(v.f_DarkElf_mesh), 'DATelier.ElfMesh'],
      })
      assert.throws(() => edit(row, { m_HumnFigh_add_mesh: [['Bad', 256, 1]] }))
      break
    }
    case 'weapongrp': {
      const first = rows[0]
      assert.equal(first.id, '1')
      assert.deepEqual(first.values.wpn_mesh, [['GamekitWeapons.small_sword_m00_wp', 1]])
      const optional = ['effB', 'rangeB', 'junk1B', 'junk2B']
      for (const key of optional) assert.equal(first.values[key], null)
      const paired = rows.filter((row) => asArray(row.values.wpn_mesh).length === 2)
      assert.equal(paired.length, 903)
      const double = paired[0]
      assert.equal(double.id, '52')
      for (const key of optional) assert.notEqual(double.values[key], null)
      // Adding the second mesh activates all dependent B fields; removing it
      // must discard only those fields and the corresponding mesh parameter.
      const created = edit(first, { wpn_mesh: [...asArray(first.values.wpn_mesh), ['DATelier.Mesh', 777]] })
      assert.equal(created.values.effB, '')
      assert.equal(created.values.rangeB, '')
      assert.deepEqual(created.values.junk1B, [0, 0, 0, 0, 0])
      assert.deepEqual(created.values.junk2B, [0, 0, 0, 0, 0, 0])
      edit(created, {
        effB: 'DATelier.Effect',
        rangeB: 'DATelier.Range',
        junk1B: [floatToBits(1.25), 0x80000000, 0, 0, 0],
        junk2B: [0, 0, 0, 0, 0, floatToBits(7.5)],
      })
      const deleted = edit(double, { wpn_mesh: asArray(double.values.wpn_mesh).slice(1) })
      assert.deepEqual(deleted.values.wpn_mesh, asArray(double.values.wpn_mesh).slice(1))
      for (const key of optional) assert.equal(deleted.values[key], null)
      assert.throws(() =>
        validateStructuredRows(
          [{ ...deleted, values: { ...deleted.values, effB: 'Inapplicable' } }],
          profile,
          t,
        ),
      )
      assert.throws(() => edit(first, { wpn_mesh: [['Missing parameter']] }))
      break
    }
    case 'npcgrp': {
      const row = rows[0],
        v = row.values
      assert.equal(row.id, '32')
      assert.equal(v.class, 'GamekitNpc2.br_z_bike')
      assert.equal(v.mesh, 'ScrydeBranchNPC.br_z_bike_m00')
      assert.equal(v.icon, 'ScrydeIcon.target_mob_fairies')
      assert.equal(v.rb_effect_on, 0)
      assert.equal(v.rb_effect, null)
      assert.equal(v.rb_effect_fl, null)
      const active = rows.filter((row) => row.values.rb_effect_on === 1)
      assert.equal(active.length, 110)
      assert.equal(active[0].id, '514')
      const enabled = edit(row, { rb_effect_on: 1 })
      assert.equal(enabled.values.rb_effect, '')
      assert.deepEqual(enabled.values.rb_effect_fl, { bits: 0 })
      edit(enabled, {
        rb_effect: 'DATelier.RaidEffect',
        rb_effect_fl: { bits: floatToBits(0.75) },
        dtab1: [...asArray(v.dtab1), 0xfedcba98],
        npcend: [...asArray(v.npcend), [{ text: 'Тест', mode: 'u', terminated: true }]],
      })
      const disabled = edit(active[0], { rb_effect_on: 0 })
      assert.equal(disabled.values.rb_effect, null)
      assert.equal(disabled.values.rb_effect_fl, null)
      assert.throws(() =>
        validateStructuredRows(
          [{ ...enabled, values: { ...enabled.values, rb_effect: null } }],
          profile,
          t,
        ),
      )
      break
    }
    default:
      throw Error('Unexpected equipment profile')
  }
  return rows.map((row) => map.get(row.id)!)
}

for (const [profile, filename, count, size, hash] of fixtures) {
  fixtureTest(
    `${filename}: exact full standard payload, conditional edits, and encrypted export`,
    async () => {
      const original = await readFile('fixtures/local/scryde-high-five/' + filename)
      const payload = await decodeLineage413(original)
      assert.ok(isLineage413(original))
      assert.equal(payload.length, size)
      assert.equal(sha(payload), hash)
      assert.equal(getStructuredProfile(profile).filename, filename)
      assert.ok(originalNames.includes(filename.toLowerCase()))
      assert.equal(profileForFilename(filename.toUpperCase()), profile)
      const doc = await parseDocument(filename, original, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.container, 'Lineage2Ver413')
      assert.equal(doc.crcProfile, undefined)
      assert.equal(doc.rows.length, count)
      assert.equal(new Set(doc.rows.map((row) => row.id)).size, count)
      assert.deepEqual(writeStructuredTable(doc.rows, profile, t), payload)
      assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), original)

      const changed = editRows(profile, doc.rows)
      const expected = writeStructuredTable(changed, profile, t)
      assert.notEqual(sha(expected), sha(payload))
      const dat = await makeDocument({ kind: 'structured', doc, rows: changed }, 'dat', t)
      assert.ok(isLineage413(dat))
      assert.deepEqual(await decodeLineage413(dat), expected)
      const reopened = await parseDocument(filename, dat, t)
      assert.ok(isStructuredDocument(reopened))
      assert.equal(reopened.container, 'Lineage2Ver413')
      assert.equal(reopened.crcProfile, undefined)
      assert.deepEqual(reopened.rows, changed)

      const differences = diffStructured(doc.rows, changed, structuredGroups(profile), profile)
      assert.equal(differences.length, profile === 'armorgrp' ? 1 : 2)
      for (const diff of differences) assert.ok(presentStructuredDifferences(diff, profile, t).length)
      assert.deepEqual(mergeStructured(doc.rows, differences, profile), changed)

      // JSON/TSV must preserve the physical container and conditional absence,
      // tuple members, UTF-16LE ASCF mode and bit-exact FLOAT32 values.
      // Armor is the largest of these tables: test the full textual export too.
      const sample = profile === 'armorgrp' ? changed : changed.filter((row, i) => row !== doc.rows[i])
      for (const format of ['json', 'txt'] as const) {
        const text = await makeDocument({ kind: 'structured', doc, rows: sample }, format, t)
        const imported = await parseDocument(filename.replace(/\.dat$/i, '.' + format), text, t)
        assert.ok(isStructuredDocument(imported))
        assert.equal(imported.profile, profile)
        assert.equal(imported.container, 'Lineage2Ver413')
        assert.equal(imported.crcProfile, undefined)
        assert.deepEqual(imported.rows, sample)
      }
    },
  )

  test(`${filename}: new document uses the standard container`, async () => {
    const doc = createDocument(filename, profile)
    assert.ok(isStructuredDocument(doc))
    assert.equal(doc.container, 'Lineage2Ver413')
    assert.equal(doc.crcProfile, undefined)
    const row = createStructuredRow(profile, [12345])
    const dat = await makeDocument({ kind: 'structured', doc, rows: [row] }, 'dat', t)
    assert.ok(isLineage413(dat))
    assert.deepEqual(readStructuredTable(await decodeLineage413(dat), profile, t), [row])
  })
}
