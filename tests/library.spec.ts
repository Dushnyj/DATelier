import { test, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

test('all catalog URLs work with exact casing under /DATelier/', async ({ request }) => {
  test.skip(!existsSync('public/originals'), 'Only the index is included in this build.')
  const entries = JSON.parse(await readFile('src/catalog.json', 'utf8'))
  for (const entry of entries) {
    const response = await request.get('originals/' + entry.name)
    expect(response.status(), entry.name).toBe(200)
    const data = await response.body()
    expect(createHash('sha256').update(data).digest('hex'), entry.name).toBe(entry.sha256)
  }
})
