import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'

if (!process.env.npm_execpath) throw Error('Use npm run test:sdk-package.')
await mkdir('.cache', { recursive: true })
const cwd = await mkdtemp(resolve('.cache/sdk-consumer-'))
const node = (...args) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8' })
const npm = (...args) => node(process.env.npm_execpath, ...args)
try {
  const [pack] = JSON.parse(npm('pack', resolve('sdk-dist'), '--json', '--offline', '--ignore-scripts'))
  assert.deepEqual(pack.files.map((f) => f.path).sort(), [
    'README.md',
    'THIRD-PARTY-NOTICES.md',
    'package.json',
    'sdk.d.ts',
    'sdk.js',
  ])
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'sdk-consumer', private: true, type: 'module' }),
  )
  npm('install', './' + pack.filename, '--offline', '--ignore-scripts', '--no-audit', '--no-fund')
  const consumer = `
import {createWorkspace, getSchema, parseRecipe, serializeRecipe, type Recipe} from 'datelier/sdk'
const recipe:Recipe = {version:1,operations:[{
  id:'label',file:'system/data.dat',kind:'update',where:{id:4},values:{text:'New'},
}]}
if (getSchema('skillgrp').keyFields.join('+') !== 'skill_id+skill_level') throw Error('Wrong key')
const result=await createWorkspace([]).build(parseRecipe(serializeRecipe(recipe)))
if(result.report.diagnostics[0].code!=='FILE_NOT_FOUND'||result.outputs.length!==0) throw Error('Expected missing file')
`
  await writeFile(join(cwd, 'index.ts'), consumer)
  await writeFile(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        target: 'ES2023',
        lib: ['ES2023'],
        types: [],
        strict: true,
        noEmit: true,
      },
    }),
  )
  node(createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', '.')
  node('index.ts')
  const original = resolve('public/originals/logongrp.dat')
  await writeFile(
    join(cwd, 'roundtrip.mjs'),
    `
    import {readFile} from 'node:fs/promises'
    import {createWorkspace} from 'datelier/sdk'
    const path='logongrp.dat'
    const bytes=await readFile(process.argv[2])
    const file=await createWorkspace([{path,bytes}]).roundTrip(path)
    if((await createWorkspace([file]).open(path)).rowCount!==8)throw Error('Invalid DAT')
  `,
  )
  node('roundtrip.mjs', original)
  console.log(pack.filename, pack.size, 'bytes: offline install, declarations and DAT round trip passed.')
} finally {
  await rm(cwd, { recursive: true, force: true })
}
