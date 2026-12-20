/** Shared key-based comparison; each schema supplies its atomic field groups. */
export type RecordKey = number | string
export type Identified = { id: RecordKey }
export type RecordDifference<R extends Identified, G extends string> = {
  id: R['id']
  base?: R
  other?: R
  changes: G[]
}

/** Canonical UINT32 and UINT32:UINT32 keys are ordered by numeric components,
 * without unsafe packing into a single integer or lexicographic sorting. */
export function compareKeys(a: RecordKey, b: RecordKey): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const left = String(a).split(':'),
    right = String(b).split(':')
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const n = Number(left[i]) - Number(right[i])
    if (n) return n
  }
  return left.length - right.length || String(a).localeCompare(String(b))
}

export function indexRecords<R extends Identified>(rows: readonly R[]): Map<R['id'], R> {
  return new Map(rows.map((row) => [row.id, row]))
}

export function recordChanges<R extends Identified>(
  rows: readonly R[],
  baseline: Map<R['id'], R>,
  equal: (a: R, b?: R) => boolean,
) {
  const ids = new Set<R['id']>(),
    removed = new Set(baseline.keys())
  for (const row of rows) {
    removed.delete(row.id)
    if (!equal(row, baseline.get(row.id))) ids.add(row.id)
  }
  return { ids, count: ids.size + removed.size }
}

type GroupFields<R, G> = (group: G) => readonly (keyof R)[]

/** Generic matching used for both flat fields and structured schema values. */
export function compareRecordsBy<R extends Identified, G extends string>(
  base: R[],
  other: R[],
  groups: G[],
  equalGroup: (a: R, b: R, group: G) => boolean,
): RecordDifference<R, G>[] {
  const a = indexRecords(base),
    b = indexRecords(other)
  const result: RecordDifference<R, G>[] = []
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const before = a.get(id),
      after = b.get(id)
    const changes =
      before && after ? groups.filter((group) => !equalGroup(before, after, group)) : [...groups]
    if (changes.length) result.push({ id, base: before, other: after, changes })
  }
  return result.sort((l, r) => compareKeys(l.id, r.id))
}

export function compareRecords<R extends Identified, G extends string>(
  base: R[],
  other: R[],
  groups: G[],
  fieldsFor: GroupFields<R, G>,
): RecordDifference<R, G>[] {
  const groupKeys = new Map(groups.map((group) => [group, fieldsFor(group)]))
  return compareRecordsBy(base, other, groups, (a, b, group) =>
    groupKeys.get(group)!.every((key) => a[key] === b[key]),
  )
}

/** Preserve order and working-only records; append full copies of selected source-only records. */
export function mergeRecordsBy<R extends Identified, G extends string>(
  base: R[],
  differences: RecordDifference<R, G>[],
  merge: (old: R, source: R, changes: G[]) => R,
  clone: (source: R) => R,
): R[] {
  const map = indexRecords(base)
  for (const { id, other, changes } of differences) {
    if (!other) continue
    const old = map.get(id)
    map.set(id, old ? merge(old, other, changes) : clone(other))
  }
  return [...map.values()]
}

export function mergeRecords<R extends Identified, G extends string>(
  base: R[],
  differences: RecordDifference<R, G>[],
  fieldsFor: GroupFields<R, G>,
): R[] {
  return mergeRecordsBy(
    base,
    differences,
    (old, other, changes) => {
      const picked = changes.flatMap((group) => fieldsFor(group))
      return { ...old, ...Object.fromEntries(picked.map((key) => [key, other[key]])) }
    },
    (source) => ({ ...source }),
  )
}
