import test from 'node:test'
import assert from 'node:assert/strict'
import { makeFile, parseFile, type DocumentFile } from '../src/files.ts'
import { blank, color, rgb, MAX_TEXT, stringPatch, validate, type Row } from '../src/model.ts'

const t = (_ru: string, en: string) => en
const rows: Row[] = [
  { ...blank(3), message: 'Золото: $s1' },
  { ...blank(9), message: 'Восстановлено $s2 ед. здоровья.', position: 5, duration: 7 },
]
const doc: DocumentFile = { name: 'example.dat', rows, layout: 'Interlude', format: 'dat' }
const encode = (text: string) => new TextEncoder().encode(text)
const fixture =
  'id\tUNK_0\tmessage\tgroup\trgba[0]\trgba[1]\trgba[2]\trgba[3]\titem_sound\tsys_msg_ref\tUNK_1[0]\tUNK_1[1]\tUNK_1[2]\tUNK_1[3]\tUNK_1[4]\tsub_msg\ttype\r\n' +
  '42\t1\tu,Золото: $s1\\0\t3\t0\t0a\tAB\t76\ta,Click\\0\ta,\t5\t3\t2\t11\t1\tu,Эхо\\0\ta,none\\0\r\n'
test('tabular FileEdit input: UTF-8/16 LE, BOM, hex, terminators, newlines and raw fields survive', async () => {
  for (const data of [
    encode(fixture),
    encode('\uFEFF' + fixture),
    encode(fixture.trimEnd()),
    new Uint8Array(Buffer.from('\uFEFF' + fixture, 'utf16le')),
  ]) {
    const open = await parseFile('sys.txt', data, t)
    const record = open.rows[0]
    assert.equal(color(record), '#AB0A00')
    assert.equal(record.unk11, 3)
    assert.equal(record.opacity, 118)
    assert.equal(record.message, 'Золото: $s1')
    assert.equal(record.messageMode, 'u')
    assert.equal(record.sysMsgRef, '')
    assert.deepEqual(await makeFile(open, open.rows, 'txt', t), data)
    const changed = await makeFile(open, [{ ...record, group: 9 }], 'txt', t)
    assert.deepEqual((await parseFile('save.tsv', changed, t)).rows, [{ ...record, group: 9 }])
    assert.equal(
      changed.reduce((n, b, i) => n + Number(b !== data[i]), 0),
      1,
    )
  }
})
test('FileEdit reads BGRA, exports BGRA and keeps named JSON channels in RGB', async () => {
  const raw = fixture.replace('0\t0a\tAB\t76', '79\t9B\tB0\tFF')
  const open = await parseFile('systemmsg-e.txt', encode(raw), t)
  assert.equal(color(open.rows[0]), '#B09B79')
  assert.equal(color(blank(123)), '#B09B79')
  assert.equal(blank(123).opacity, 255)
  const edit = { ...open.rows[0], ...rgb('#123456'), opacity: 0x78 }
  assert.deepEqual(
    await makeFile(open, [edit], 'txt', t),
    encode(raw.replace('79\t9B\tB0\tFF', '56\t34\t12\t78')),
  )
  const json = await makeFile(open, [edit], 'json', t)
  const saved = JSON.parse(new TextDecoder().decode(json)).rows[0]
  assert.deepEqual([saved.colorR, saved.colorG, saved.colorB, saved.opacity], [0x12, 0x34, 0x56, 0x78])
  assert.deepEqual((await parseFile('save.json', json, t)).rows, [edit])
})
for (const layout of ['Interlude', 'TheSourceOfFlame'] as const) {
  test(layout + ' writes and reads the actual BGRA bytes of a plain DAT', async () => {
    // Count, ID, UNK_0, empty string length and group occupy the first 17 bytes.
    const bytes = await makeFile({ ...doc, layout }, [blank(21)], 'dat', t)
    assert.deepEqual([...bytes.slice(17, 21)], [0x79, 0x9b, 0xb0, 0xff])
    bytes.set([0x51, 0x63, 0xe9, 0x80], 17)
    const opened = await parseFile('test.dat', bytes, t)
    assert.equal(color(opened.rows[0]), '#E96351')
    assert.equal(opened.rows[0].opacity, 128)
    const edited = { ...opened.rows[0], ...rgb('#FF0000') }
    const saved = await makeFile(opened, [edited], 'dat', t)
    assert.deepEqual([...saved.slice(17, 21)], [0, 0, 255, 128])
    assert.deepEqual(saved.slice(0, 17), bytes.slice(0, 17))
    assert.deepEqual(saved.slice(21), bytes.slice(21))
  })
}
for (const format of ['dat', 'txt', 'json'] as const) {
  test(format + ' retains all editable fields through a fresh document', async () => {
    const edited: Row = {
      ...blank(4294967295),
      unk0: 42424,
      unk11: 35,
      position: 8,
      head: 1,
      colorG: 156,
      opacity: 80,
      group: 345,
      type: 'damage',
      message: 'Тест 🌙 $s1',
      subMessage: '$c1',
      itemSound: 'Light',
      speed: 11,
      duration: 224,
      sysMsgRef: 'reference',
    }
    const source = [...rows, edited]
    const bytes = await makeFile(doc, source, format, t)
    const read = await parseFile('read.' + format, bytes, t)
    assert.deepEqual(read.rows, source)
    assert.deepEqual(await makeFile(read, [...read.rows], format, t), bytes)
  })
}
test('plain extended layout: numeric sound/voice, GFX and custom fields remain intact', async () => {
  const record: Row = {
    ...blank(3),
    message: 'Actual text',
    unk2: 23,
    screenParam: 'test',
    itemSound: '42',
    sysMsgRef: '4096',
    gfxSubMessage: 'Подпись',
    gfxSubMessageMode: 'u',
    gfxScreenParam: 'suffix',
  }
  const flame: DocumentFile = { ...doc, rows: [record], layout: 'TheSourceOfFlame' }
  const out = await parseFile('flame.dat', await makeFile(flame, [record], 'dat', t), t)
  assert.equal(out.layout, 'TheSourceOfFlame')
  assert.deepEqual(out.rows, [record])
  await assert.rejects(() => makeFile(flame, [record], 'txt', t))
  await assert.rejects(() => makeFile(flame, [{ ...record, itemSound: 'name' }], 'dat', t))
})
test('compact lengths, Unicode including surrogate pairs, Latin-1 and endianness', async () => {
  const cases = [0, 1, 62, 63, 64, 127, 255, 840, MAX_TEXT]
  const list: Row[] = cases.map((n, id) => ({
    ...blank(id),
    message: 'я'.repeat(n),
    itemSound: 'ÿ'.repeat(n),
  }))
  const bytes = await makeFile(doc, list, 'dat', t)
  assert.deepEqual([...bytes.slice(0, 12)], [9, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0])
  assert.deepEqual((await parseFile('test.dat', bytes, t)).rows, list)
  await assert.rejects(() => makeFile(doc, [{ ...blank(1), message: 'a'.repeat(MAX_TEXT + 1) }], 'dat', t))
  assert.deepEqual(stringPatch(blank(1), 'itemSound', 'Привет'), {
    itemSound: 'Привет',
    itemSoundMode: 'u',
  })
})
test('rejects invalid rows, unknown structures, truncation and trailing bytes', async () => {
  const bytes = await makeFile(doc, rows, 'dat', t)
  for (const broken of [
    bytes.slice(0, -1),
    new Uint8Array([...bytes, 1]),
    new Uint8Array(),
    new Uint8Array([255, 255, 255, 255, 0, 0]),
  ])
    await assert.rejects(() => parseFile('bad.dat', broken, t))
  for (const wrong of [
    { id: 1.2 },
    { position: -1 },
    { opacity: 256 },
    { message: '\u0000' },
    { message: '\ud801' },
    { speed: Infinity },
    { type: 'Я' },
  ])
    assert.throws(() => validate([{ ...blank(1), ...wrong }], 'Interlude', t))
  assert.throws(() => validate([blank(1), blank(1)], 'Interlude', t), /Duplicate ID/)
  await assert.rejects(() => parseFile('bad.txt', encode('id\tUNK_0\tmessage'), t))
  await assert.rejects(() => parseFile('bad.json', encode('{"rows":[]}'), t))
  await assert.rejects(
    () => parseFile('wrong.dat', Buffer.from('GamekitData413', 'utf16le'), t),
    /GamekitData413/,
  )
})
