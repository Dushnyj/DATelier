/** Shared ID-based comparison; each schema supplies its atomic field groups. */
export type Identified = { id: number }
export type RecordDifference<R extends Identified, G extends string> = {
  id: number
  base?: R
  other?: R
  changes: G[]
}

export function indexRecords<R extends Identified>(rows: readonly R[]) {
  return new Map(rows.map((row) => [row.id, row]))
}
export function recordChanges<R extends Identified>(
  rows: readonly R[],
  baseline: Map<number, R>,
  equal: (a: R, b?: R) => boolean,
) {
  const ids = new Set<number>(),
    removed = new Set(baseline.keys())
  for (const row of rows) {
    removed.delete(row.id)
    if (!equal(row, baseline.get(row.id))) ids.add(row.id)
  }
  return { ids, count: ids.size + removed.size }
}

type GroupFields<R, G> = (group: G) => readonly (keyof R)[]

export function compareRecords<R extends Identified, G extends string>(
  base: R[],
  other: R[],
  groups: G[],
  fieldsFor: GroupFields<R, G>,
): RecordDifference<R, G>[] {
  const a = indexRecords(base),
    b = indexRecords(other)
  const result: RecordDifference<R, G>[] = []
  const groupKeys = groups.map((group) => ({ group, fields: fieldsFor(group) }))
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const before = a.get(id),
      after = b.get(id)
    const changes =
      before && after
        ? groupKeys
            .filter(({ fields }) => fields.some((key) => before[key] !== after[key]))
            .map(({ group }) => group)
        : [...groups]
    if (changes.length) result.push({ id, base: before, other: after, changes })
  }
  return result.sort((l, r) => l.id - r.id)
}

/** Preserve order and working-only records; append full copies of selected source-only records. */
export function mergeRecords<R extends Identified, G extends string>(
  base: R[],
  differences: RecordDifference<R, G>[],
  fieldsFor: GroupFields<R, G>,
): R[] {
  const map = indexRecords(base)
  for (const { id, other, changes } of differences) {
    if (!other) continue
    const old = map.get(id)
    if (!old) {
      map.set(id, { ...other })
      continue
    }
    const picked = changes.flatMap((group) => fieldsFor(group))
    map.set(id, { ...old, ...Object.fromEntries(picked.map((key) => [key, other[key]])) })
  }
  return [...map.values()]
}
