import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  createDocument,
  compatible,
  isTextDocument,
  makeDocument,
  makeTextFile,
  parseDocument,
  ProfileRequiredError,
  sameText,
} from '../src/documents.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { originalNames, profileForFilename, textProfiles, type TextProfileId } from '../src/profiles.ts'
import { blankTextRow, patchText, type TextRow } from '../src/textTable.ts'
import { session, workspaceReducer, snapshot, unsaved } from '../src/Workspace.ts'
import { blank } from '../src/model.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const counts = { sysstring: 3674, npcstring: 6341, classinfo: 12, instantzonedata: 187, obscene: 0 }
test('registry exposes the supported EN/RU families and handles edited filenames', () => {
  assert.equal(originalNames.length, 78)
  assert.equal(new Set(originalNames).size, 78)
  for (const name of originalNames)
    assert.equal(
      profileForFilename(name.toUpperCase()),
      name.replace(/-(?:e|ru)\.dat$/, '').replace(/\.dat$/, ''),
    )
  assert.equal(profileForFilename('NPCSTRING-RU-edited.DAT'), 'npcstring')
  assert.equal(profileForFilename('creditgrp-e.dat'), 'creditgrp')
})

for (const profile of Object.keys(textProfiles) as TextProfileId[]) {
  for (const lang of ['e', 'ru']) {
    const name = profile + '-' + lang + '.dat'
    const path = new URL('../fixtures/local/scryde-high-five/' + name, import.meta.url)
    fixtureTest(
      name + ': routes, edits, exports and reopens encrypted DAT, JSON and TSV',
      { skip: !existsSync(path) },
      async () => {
        const source = new Uint8Array(readLegacyGamekitFixture(path))
        const doc = await parseDocument(name, source, t)
        assert.ok(isTextDocument(doc))
        assert.equal(doc.profile, profile)
        assert.equal(doc.rows.length, counts[profile])
        assert.equal(doc.container, 'GamekitData413')
        assert.equal(doc.crcProfile, textProfiles[profile].crcProfile)
        assert.deepEqual(await makeTextFile(doc, doc.rows, 'dat', t), source)
        // Force serialization rather than the unchanged-original optimization.
        const reserialized = await makeTextFile(doc, [...doc.rows], 'dat', t)
        assert.deepEqual(
          (await decodeGamekit413WithProfile(reserialized)).payload,
          (await decodeGamekit413WithProfile(source)).payload,
        )
        const baseRows = doc.rows.length ? doc.rows : [blankTextRow(1)]
        const rows = baseRows.map((r, i) => (i ? r : { ...r, ...patchText(r, 'Проверка DATelier $s1 🚀') }))
        const saved = await makeDocument({ kind: 'text', doc, rows }, 'dat', t)
        const reopened = await parseDocument(name.replace('.dat', '-edited.dat'), saved, t)
        assert.ok(isTextDocument(reopened))
        assert.equal(reopened.crcProfile, doc.crcProfile)
        assert.deepEqual(reopened.rows, rows)

        const project = await parseDocument('renamed.json', await makeTextFile(doc, rows, 'json', t), t)
        assert.ok(isTextDocument(project))
        assert.equal(project.profile, profile)
        assert.equal(project.crcProfile, doc.crcProfile)
        assert.deepEqual(project.rows, rows)
        assert.deepEqual(
          (await decodeGamekit413WithProfile(await makeTextFile(project, project.rows, 'dat', t))).payload,
          (await decodeGamekit413WithProfile(saved)).payload,
        )

        const table = await parseDocument(
          name.replace('.dat', '.txt'),
          await makeTextFile(doc, rows, 'txt', t),
          t,
        )
        assert.ok(isTextDocument(table))
        assert.equal(table.crcProfile, doc.crcProfile)
        assert.deepEqual(table.rows, rows)
      },
    )
  }
}
test('unknown identical-shape DAT requires an explicit family; named and project identity cannot be guessed from contents', async () => {
  const doc = createDocument('sysstring-e.dat', 'sysstring')
  assert.ok(isTextDocument(doc))
  const rows: TextRow[] = [{ id: 33, text: 'a', mode: 'a', terminated: true }]
  const dat = await makeTextFile(doc, rows, 'dat', t)
  await assert.rejects(parseDocument('my-copy.dat', dat, t), ProfileRequiredError)
  const reopened = await parseDocument('my-copy.dat', dat, t, 'sysstring')
  assert.ok(isTextDocument(reopened))
  assert.equal(reopened.profile, 'sysstring')
  assert.deepEqual(reopened.rows, rows)
  const named = await parseDocument('classinfo-e.dat', dat, t, 'sysstring')
  assert.ok(isTextDocument(named))
  assert.equal(named.profile, 'classinfo')
  assert.equal(compatible(doc, named), false)
  const en = await parseDocument('sysstring-ru.dat', dat, t)
  assert.equal(compatible(doc, en), true)
  assert.equal(compatible(doc, createDocument('systemmsg-e.dat', 'systemmsg')), false)
  await assert.rejects(parseDocument('systemmsg-e.dat', dat, t))
})
test('TSV round-trips escaped controls, literal backslashes and exact empty ASCF representations', async () => {
  const doc = createDocument('npcstring-ru.dat', 'npcstring')
  assert.ok(isTextDocument(doc))
  const rows: TextRow[] = [
    { id: 0, text: 'Literal \\0\\n\t \r\n café', mode: 'a', terminated: false },
    { id: 1, text: 'Юникод\t 🚀\n', mode: 'u', terminated: true },
    blankTextRow(2, 'a'),
    blankTextRow(3, 'u'),
    { ...blankTextRow(4, 'u'), terminated: true },
  ]
  const tsv = await makeTextFile(doc, rows, 'txt', t)
  const parsed = await parseDocument('npcstring-ru.txt', tsv, t)
  assert.ok(isTextDocument(parsed))
  assert.deepEqual(parsed.rows, rows)
  const renamed = await parseDocument('rename.tsv', tsv, t)
  assert.ok(isTextDocument(renamed))
  assert.equal(renamed.profile, 'npcstring')
  assert.equal(renamed.container, 'Lineage2Ver413')
  assert.deepEqual(renamed.rows, rows)
  const misleading = await parseDocument('classinfo-ru.txt', tsv, t)
  assert.ok(isTextDocument(misleading))
  assert.equal(misleading.profile, 'npcstring')
  const metadataFree = new TextEncoder().encode(
    new TextDecoder().decode(tsv).split('\n').slice(1).join('\n'),
  )
  const detected = await parseDocument('rename.tsv', metadataFree, t)
  assert.ok(isTextDocument(detected))
  assert.equal(detected.profile, 'npcstring')
  assert.deepEqual(detected.rows, rows)
  const utf16 = new Uint8Array(
    Buffer.concat([Buffer.from([255, 254]), Buffer.from(new TextDecoder().decode(tsv), 'utf16le')]),
  )
  const wide = await parseDocument('npcstring-ru.txt', utf16, t)
  assert.deepEqual(wide.rows, rows)
  const malformed = new TextEncoder().encode('id\tstring\n0\ta,invalid\\x\n')
  await assert.rejects(parseDocument('npcstring-e.txt', malformed, t))
})
test('text JSON rejects unknown profile, invalid CRC metadata, duplicate IDs and invalid ANSI', async () => {
  const encode = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj))
  const valid = { datelier: 1, profile: 'sysstring', rows: [blankTextRow(1)] }
  for (const change of [
    { profile: 'actionname' },
    { crcProfile: 'Lineage2Ver413' },
    { container: 'GamekitData413', crcProfile: 'wrong' },
    { rows: [blankTextRow(1), blankTextRow(1)] },
    { rows: [{ id: 1, text: 'Русский', mode: 'a', terminated: true }] },
    { rows: [{ ...blankTextRow(1), unexpected: 1 }] },
  ])
    await assert.rejects(parseDocument('text.json', encode({ ...valid, ...change }), t))
})
test('shared workspace history, snapshots and family compatibility are independent', () => {
  const base = {
    ...createDocument('sysstring-e.dat', 'sysstring'),
    kind: 'text' as const,
    profile: 'sysstring' as const,
    rows: [blankTextRow(10)],
  }
  const next = { ...base.rows[0], text: 'abc', terminated: true }
  const left = session('left', base)
  const right = session('right', { ...base, name: 'sysstring-ru.dat' })
  const other = session('other', { ...base, profile: 'classinfo' })
  const system = session('system', {
    name: 'systemmsg-e.dat',
    layout: 'Interlude',
    format: 'dat',
    rows: [blank(10)],
  })
  let state = { active: left.key, sessions: [left, right, other, system] } as Parameters<
    typeof workspaceReducer
  >[0]
  state = workspaceReducer(state, {
    kind: 'text-edit',
    key: left.key,
    action: { type: 'edit', id: 10, rows: [next] },
  })
  assert.ok(unsaved(state.sessions[0].history))
  assert.equal(state.sessions[1], right)
  state = workspaceReducer(state, {
    kind: 'compare',
    key: left.key,
    donor: snapshot(right),
    origin: 'session',
  })
  assert.equal(state.sessions[0].donorOrigin, 'session')
  const previous = state.sessions[0]
  state = workspaceReducer(state, {
    kind: 'compare',
    key: left.key,
    donor: snapshot(other),
    origin: 'session',
  })
  assert.equal(state.sessions[0], previous)
  state = workspaceReducer(state, { kind: 'history', key: left.key, action: { type: 'undo' } })
  assert.equal(unsaved(state.sessions[0].history), false)
  state = workspaceReducer(state, { kind: 'history', key: left.key, action: { type: 'redo' } })
  assert.ok(unsaved(state.sessions[0].history))
  const active = state.sessions[0]
  assert.equal(active.kind, 'text')
  assert.ok(sameText(active.history.rows[0], next))
  state = workspaceReducer(state, { kind: 'history', key: left.key, action: { type: 'save' } })
  assert.equal(unsaved(state.sessions[0].history), false)
  assert.equal(state.sessions[3], system)
})
test('empty renamed binary explicitly asks for a table type; identified SystemMsg remains supported', async () => {
  const doc = createDocument('sysstring-e.dat', 'sysstring')
  assert.ok(isTextDocument(doc))
  const empty = await makeTextFile(doc, [], 'dat', t)
  await assert.rejects(
    parseDocument('empty.dat', empty, t),
    (err: unknown) =>
      err instanceof ProfileRequiredError &&
      err.candidates.includes('systemmsg') &&
      err.candidates.includes('sysstring') &&
      err.candidates.includes('obscene') &&
      !err.candidates.includes('eula'),
  )
  const chosen = await parseDocument('empty.dat', empty, t, 'sysstring')
  assert.ok(isTextDocument(chosen))
  const message = {
    name: 'systemmsg-e.dat',
    layout: 'Interlude' as const,
    format: 'dat' as const,
    container: 'GamekitData413' as const,
    rows: [blank(10)],
  }
  const encrypted = await makeDocument({ kind: 'systemmsg', doc: message, rows: message.rows }, 'dat', t)
  const reopened = await parseDocument('random-name.dat', encrypted, t)
  assert.ok(!isTextDocument(reopened))
  assert.deepEqual(reopened.rows, message.rows)
})
