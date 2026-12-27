import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// No editor shell, imports from src, live HTTP server, or external data.
test.use({ serviceWorkers: 'block' })
test('standalone SDK ESM preflights, rebuilds and reopens a DAT in an isolated browser', async ({
  page,
  context,
}) => {
  const origin = 'https://sdk.datelier.test'
  const requested: string[] = []
  const bundle = await readFile('sdk-dist/sdk.js')
  const fixture = await readFile('public/originals/classinfo-e.dat')
  await context.route('**/*', async (route) => {
    const url = route.request().url()
    requested.push(url)
    if (url === origin + '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><link rel="icon" href="data:,">',
      })
    if (url === origin + '/sdk.js') return route.fulfill({ contentType: 'text/javascript', body: bundle })
    if (url === origin + '/fixture.dat')
      return route.fulfill({ contentType: 'application/octet-stream', body: fixture })
    return route.abort()
  })
  await page.goto(origin + '/')
  const result = await page.evaluate(async () => {
    const moduleUrl = new URL('/sdk.js', location.href).href
    const sdk: typeof import('../src/sdk.ts') = await import(moduleUrl)
    const bytes = new Uint8Array(await (await fetch('/fixture.dat')).arrayBuffer())
    const file = 'system/classinfo-e.dat'
    const ws = sdk.createWorkspace([{ path: file, bytes }])
    const original = await ws.open(file)
    const first = original.select({}, { limit: 1 })[0]
    const where = { id: first.id }
    const { report, pinned } = await ws.preflight({
      version: 1,
      operations: [
        {
          id: 'name',
          kind: 'update',
          file,
          where,
          values: { text: 'Browser SDK', mode: 'a', terminated: true },
        },
      ],
    })
    if (!report.ok) throw Error(JSON.stringify(report.diagnostics))
    const built = await ws.build(sdk.parseRecipe(sdk.serializeRecipe(pinned)), { requirePinned: true })
    if (!built.report.ok) throw Error(JSON.stringify(built.report.diagnostics))
    const output = await sdk.createWorkspace(built.outputs).open(file)
    return {
      changes: report.changes.length,
      originalIntact:
        first.text !== 'Browser SDK' && (await ws.open(file)).select(where)[0].text === first.text,
      rows: output.rowCount,
      crc: output.crcProfile,
      text: output.select(where)[0].text,
    }
  })
  expect(result).toEqual({
    changes: 1,
    originalIntact: true,
    rows: 12,
    crc: 'Lineage2Ver413',
    text: 'Browser SDK',
  })
  expect(requested).toEqual([origin + '/', origin + '/sdk.js', origin + '/fixture.dat'])
})
