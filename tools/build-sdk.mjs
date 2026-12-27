import { copyFile, readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'
import { build } from 'vite'

const entry = 'src/sdk.ts'
const outDir = 'sdk-dist'
const { name, version, engines, repository, homepage } = JSON.parse(await readFile('package.json', 'utf8'))
const { outputText, diagnostics } = ts.transpileDeclaration(await readFile(entry, 'utf8'), {
  fileName: entry,
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
})
if (diagnostics?.length)
  throw Error(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'))

// This is not a Pages build. Do not copy public/, load React plugins, or expose internals.
await build({
  configFile: false,
  publicDir: false,
  build: { outDir, target: 'es2023', lib: { entry, formats: ['es'], fileName: () => 'sdk.js' } },
})
const manifest = {
  name,
  version,
  repository,
  homepage,
  private: true,
  type: 'module',
  engines,
  sideEffects: false,
  description: 'Headless DATelier SDK for Scryde High Five / GamekitData413',
  exports: { './sdk': { types: './sdk.d.ts', import: './sdk.js' } },
  files: ['sdk.js', 'sdk.d.ts', 'THIRD-PARTY-NOTICES.md'],
}
await Promise.all([
  writeFile(outDir + '/sdk.d.ts', outputText),
  writeFile(outDir + '/package.json', JSON.stringify(manifest, null, 2) + '\n'),
  copyFile('docs/sdk.md', outDir + '/README.md'),
  copyFile('node_modules/egoroof-blowfish/LICENSE.md', outDir + '/THIRD-PARTY-NOTICES.md'),
])
