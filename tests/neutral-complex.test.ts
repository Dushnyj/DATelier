import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import {
  getStructuredProfile,
  type StructuredProfileId,
  type StructuredValue,
} from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const sha = (payload: Uint8Array) => createHash('sha256').update(payload).digest('hex')
// Independently verified using l2disasm/l2asm with the original Scryde DDFs;
// AdditionalItemgrp's temporary DDF expresses the observed fixed 56-byte row.
const fixtures = [
  [
    'additionalitemgrp',
    'AdditionalItemgrp.dat',
    19194,
    1074881,
    'Lineage2Ver413',
    'cb244f4c2cc585d38ba8577a4e99e5409ba7cb21dd7ca3c70b126b5df75c2f0b',
  ],
  [
    'etcitemgrp',
    'etcitemgrp.dat',
    12899,
    5039531,
    'GamekitData413',
    'dcfba6869665461cc9007a74262bdb07266c37edc69d2b719ec35196f0683913',
  ],
  [
    'chargrp',
    'chargrp.dat',
    17,
    203412,
    'Lineage2Ver413',
    '7d6a4f35c6fd47dd761f6f9f61696ec2602bdabab60bd033e3217d924144fd7f',
  ],
  [
    'recipe-c',
    'Recipe-c.dat',
    1018,
    110481,
    'GamekitData413',
    'aa07b0a254e422542911aaa89f7413f4d9819ed1033471b79eb7b7c499f376e0',
  ],
  [
    'vehiclepartsgrp',
    'vehiclepartsgrp.dat',
    4,
    2685,
    'Lineage2Ver413',
    'f56638c1cb99e27cc3dbd45caa5b2e2f08ae89d2a1b34d07ffd96a60d5f64497',
  ],
] as const

const asArray = (value: StructuredValue) => {
  assert.ok(Array.isArray(value))
  return value
}
const editFirst = (profile: StructuredProfileId, row: StructuredRow, originalPayload: Uint8Array) => {
  const values = { ...row.values }
  switch (profile) {
    case 'additionalitemgrp': {
      assert.equal(row.id, '17')
      assert.equal(values.word_13, 0xffffffff)
      assert.equal(values.word_01, 0)
      values.word_13 = 123456789
      break
    }
    case 'etcitemgrp': {
      assert.equal(row.id, '17')
      assert.equal(values.tag, 2)
      assert.equal(values.drop_mesh1, 'dropitems.drop_quiver_m00')
      assert.equal(asArray(values.icon).length, 5)
      assert.equal(asArray(values.newdata).length, 8)
      assert.equal(asArray(values.mesh_tex_pair_mesh).length, 1)
      assert.equal(asArray(values.mesh_tex_pair_tex).length, 1)
      values.icon = ['icon.datelier_test', ...asArray(values.icon).slice(1)]
      values.UNK_2_tab = [...asArray(values.UNK_2_tab), 0xabcdef01]
      values.mesh_tex_pair_tex = [...asArray(values.mesh_tex_pair_tex), 'custom.Tex']
      break
    }
    case 'chargrp': {
      assert.equal(row.id, '1')
      assert.deepEqual(values.name, { text: 'MFighter', mode: 'a', terminated: true })
      assert.equal(asArray(values.hair_tab).length, 300)
      assert.equal(asArray(values.hair_tab)[0], 'Fighter.MFighter_m000_m00_ah')
      assert.equal(asArray(values.void_1).length, 360)
      assert.equal(asArray(values.void_2).length, 90)
      assert.equal(Object.hasOwn(values, 'cnt_att'), false)
      // A raw UNICODE length DWORD, not a row count, begins the file.
      assert.equal(new DataView(originalPayload.buffer, originalPayload.byteOffset).getUint32(0, true), 56)
      values.hair_tab = ['Fighter.TestHair', ...asArray(values.hair_tab).slice(1)]
      values.snd_att = [...asArray(values.snd_att), 'Test.AttackSound']
      values.snd_def = [...asArray(values.snd_def), 'Test.DefenseSound', 'Test.DefenseSound2']
      values.glove_tab_byte_1 = [1, 255, 0]
      break
    }
    case 'recipe-c': {
      assert.equal(row.id, '1')
      assert.deepEqual(values.name, { text: 'mk_wooden_arrow', mode: 'a', terminated: true })
      assert.equal(values.id_recipe, 1666)
      assert.equal(values.id_item, 17)
      assert.equal(values.count, 500)
      assert.equal(values.materials_extra, 0)
      assert.deepEqual(values.materials, [
        [1864, 4],
        [1869, 2],
      ])
      assert.equal(Object.hasOwn(values, 'materials_count'), false)
      values.materials_extra = 1
      values.materials = [...asArray(values.materials), [4321, 3]]
      break
    }
    case 'vehiclepartsgrp': {
      assert.equal(row.id, '1')
      assert.equal(values.name, 'GamekitVehicle.SmallAirShipBody')
      assert.deepEqual(values.tab1, [2, 3, 4])
      assert.deepEqual(values.tab2, [])
      assert.equal(asArray(values.sounds).length, 5)
      values.tab2 = [10, -5, 0]
      values.mshtex_mesh = [...asArray(values.mshtex_mesh), 'Test.VehicleMesh']
      values.sounds2 = [...asArray(values.sounds2), 'Test.VehicleSound']
      break
    }
    default:
      throw Error('Unexpected fixture profile')
  }
  return { ...row, values }
}

for (const [profile, filename, count, size, crc, hash] of fixtures) {
  fixtureTest(
    `${filename}: original full payload, exact row identities, and edited encrypted export`,
    async () => {
      const original = await readLegacyGamekitFixture(`fixtures/local/scryde-high-five/${filename}`)
      const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
      assert.equal(crcProfile, crc)
      assert.equal(payload.length, size)
      assert.equal(sha(payload), hash)
      assert.equal(getStructuredProfile(profile).filename, filename)
      assert.ok(originalNames.some((name) => name.toLowerCase() === filename.toLowerCase()))
      assert.equal(profileForFilename(filename.toUpperCase()), profile)
      const doc = await parseDocument(filename, original, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.crcProfile, crc)
      assert.equal(doc.rows.length, count)
      assert.equal(new Set(doc.rows.map((row) => row.id)).size, count)
      assert.deepEqual(writeStructuredTable(doc.rows, profile, t), payload)
      assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), original)
      const changed = [editFirst(profile, doc.rows[0], payload), ...doc.rows.slice(1)]
      const expected = writeStructuredTable(changed, profile, t)
      assert.notDeepEqual(expected, payload)
      if (profile === 'additionalitemgrp') {
        // Only a single DWORD changes. The record count, ID and other 13 words remain intact.
        const independent = Buffer.from(payload)
        independent.writeUInt32LE(123456789, 4 + 13 * 4)
        assert.deepEqual(Buffer.from(expected), independent)
      }
      const dat = await makeDocument({ kind: 'structured', doc, rows: changed }, 'dat', t)
      const decoded = await decodeGamekit413WithProfile(dat)
      assert.equal(decoded.crcProfile, crc)
      assert.deepEqual(decoded.payload, expected)
      assert.deepEqual(readStructuredTable(decoded.payload, profile, t), changed)
      const reopened = await parseDocument(filename, dat, t)
      assert.ok(isStructuredDocument(reopened))
      assert.deepEqual(reopened.rows, changed)
      // Compare and selected field transfer with nested lists/tuples detached from donor.
      const differences = diffStructured(doc.rows, changed, structuredGroups(profile), profile)
      assert.equal(differences.length, 1)
      assert.deepEqual(mergeStructured(doc.rows, differences, profile), changed)
      for (const format of ['json', 'txt'] as const) {
        const text = await makeDocument({ kind: 'structured', doc, rows: changed }, format, t)
        const imported = await parseDocument(filename.replace(/\.dat$/i, '.' + format), text, t)
        assert.ok(isStructuredDocument(imported))
        assert.equal(imported.profile, profile)
        assert.equal(imported.crcProfile, crc)
        assert.deepEqual(imported.rows, changed)
      }
    },
  )
}

fixtureTest(
  'Recipe-c MAT2 count and pair members are validated without losing a duplicate recipe ID',
  async () => {
    const recipe = await decodeGamekit413WithProfile(
      await readLegacyGamekitFixture('fixtures/local/scryde-high-five/Recipe-c.dat'),
    )
    const rows = readStructuredTable(recipe.payload, 'recipe-c', t)
    const duplicate = rows.filter((row) => row.values.id_recipe === 5008)
    assert.equal(duplicate.length, 2)
    assert.notEqual(duplicate[0].id, duplicate[1].id)
    const row = createStructuredRow('recipe-c', [99999])
    assert.deepEqual(row.values.materials, [])
    assert.equal(Object.hasOwn(row.values, 'materials_count'), false)
    const malformed = { ...row, values: { ...row.values, materials: [[1]] } }
    assert.throws(() => validateStructuredRows([malformed], 'recipe-c', t))
    const badMember = { ...row, values: { ...row.values, materials: [[1, 'a']] } }
    assert.throws(() => validateStructuredRows([badMember], 'recipe-c', t))
  },
)

fixtureTest(
  'CharGrp preserves the last empty record and rejects missing/reordered positions and invalid fixed hair array length',
  async () => {
    const source = await decodeGamekit413WithProfile(
      await readLegacyGamekitFixture('fixtures/local/scryde-high-five/chargrp.dat'),
    )
    const rows = readStructuredTable(source.payload, 'chargrp', t)
    assert.equal(rows.at(-1)?.id, '17')
    assert.deepEqual(rows.at(-1)?.values.name, { text: '', mode: 'a', terminated: false })
    assert.throws(() => validateStructuredRows(rows.slice(1), 'chargrp', t))
    assert.throws(() => validateStructuredRows([...rows].reverse(), 'chargrp', t))
    const invalid = { ...rows[0], values: { ...rows[0].values, hair_tab: [] } }
    assert.throws(() => validateStructuredRows([invalid, ...rows.slice(1)], 'chargrp', t))
    const fresh = createDocument('chargrp.dat', 'chargrp')
    assert.ok(isStructuredDocument(fresh))
    assert.equal(fresh.rows.length, 17)
    assert.deepEqual(
      fresh.rows.map((row) => row.id),
      Array.from({ length: 17 }, (_, i) => String(i + 1)),
    )
    assert.ok(fresh.rows.every((row) => asArray(row.values.hair_tab).length === 300))
  },
)
