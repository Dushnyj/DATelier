import type { BuildOptions, Diagnostic, Recipe, Stage } from '../sdk.ts'
import { isFloat32Value } from '../structuredTable.ts'

export function problem(code: string, stage: Stage, message: string, file: string | null = null) {
  const diagnostic: Diagnostic = { code, stage, file, operation: null, severity: 'error', message }
  return Object.assign(new Error(message), { diagnostic })
}
export function hasDiagnostic(error: unknown): error is Error & { diagnostic: Diagnostic } {
  return (
    error instanceof Error &&
    'diagnostic' in error &&
    record(error.diagnostic) &&
    typeof error.diagnostic.code === 'string'
  )
}
export function contextual(error: unknown, code: string, stage: Stage, file: string) {
  if (hasDiagnostic(error)) {
    error.diagnostic.file ??= file
    return error
  }
  return problem(code, stage, error instanceof Error ? error.message : String(error), file)
}

function validPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    /\.dat$/i.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          part.length > 0 &&
          !/[<>:"\\|?*\u0000-\u001f]|[. ]$/u.test(part) &&
          !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
      )
  )
}
export function checkPath(path: string) {
  if (!validPath(path))
    throw problem('INVALID_PATH', 'input', 'Expected a relative DAT path using / separators.', path)
}

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}
function only(obj: Record<string, unknown>, keys: string[]) {
  return Object.keys(obj).every((k) => keys.includes(k))
}
export function checkedOptions(input: BuildOptions, allowMode = false): BuildOptions {
  if (
    !record(input) ||
    !only(input, allowMode ? ['mode', 'requirePinned'] : ['requirePinned']) ||
    (input.mode !== undefined && input.mode !== 'independent' && input.mode !== 'atomic') ||
    (input.requirePinned !== undefined && typeof input.requirePinned !== 'boolean')
  )
    throw problem(
      'INVALID_OPTIONS',
      'input',
      'Expected a supported transaction mode and a boolean requirePinned flag.',
    )
  return { mode: input.mode, requirePinned: input.requirePinned }
}
function data(value: unknown, depth = 0): boolean {
  if (depth > 32) return false
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    Number.isSafeInteger(value)
  )
    return true
  if (Array.isArray(value))
    return Object.keys(value).length === value.length && value.every((v) => data(v, depth + 1))
  return (
    isFloat32Value(value) ||
    (record(value) &&
      only(value, ['mode', 'terminated', 'text']) &&
      (value.mode === 'a' || value.mode === 'u') &&
      typeof value.text === 'string' &&
      typeof value.terminated === 'boolean')
  )
}
function cells(value: unknown) {
  return (
    record(value) &&
    Object.keys(value).length > 0 &&
    Object.entries(value).every(
      ([key, v]) => !['__proto__', 'constructor', 'prototype'].includes(key) && data(v),
    )
  )
}
function validOperation(op: unknown) {
  if (!record(op) || typeof op.id !== 'string' || !op.id.trim() || !validPath(op.file)) return false
  if ('enabled' in op && typeof op.enabled !== 'boolean') return false
  if (typeof op.kind !== 'string' || !['add', 'update', 'delete'].includes(op.kind)) return false
  const allowed = ['id', 'file', 'kind', 'enabled', 'expected']
  if (op.kind !== 'delete') {
    if (!cells(op.values)) return false
    allowed.push('values')
  }
  if (op.kind !== 'add') {
    if (!cells(op.where)) return false
    allowed.push('where')
  }
  if ('expected' in op) {
    const pin = op.expected
    if (
      !record(pin) ||
      !only(pin, ['file', 'kind', 'profile', 'sha256', 'before', 'where']) ||
      !validPath(pin.file) ||
      typeof pin.kind !== 'string' ||
      !['add', 'update', 'delete'].includes(pin.kind) ||
      typeof pin.profile !== 'string' ||
      !pin.profile ||
      typeof pin.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(pin.sha256) ||
      !cells(pin.where) ||
      (pin.kind === 'add' ? pin.before !== null : !cells(pin.before))
    )
      return false
  }
  return only(op, allowed)
}

// Validate before copying, so lossy JSON conversions cannot silently turn invalid values into null.
export function checkedRecipe(input: unknown): Recipe {
  const fail = () =>
    problem(
      'INVALID_RECIPE',
      'recipe',
      'Expected a v1 recipe with unique IDs, relative DAT paths and typed cells.',
    )
  if (
    !record(input) ||
    !only(input, ['version', 'operations']) ||
    input.version !== 1 ||
    !Array.isArray(input.operations)
  )
    throw fail()
  const ids = new Set<string>()
  for (const op of input.operations) {
    if (!validOperation(op) || ids.has(op.id)) throw fail()
    ids.add(op.id)
  }
  return structuredClone(input) as unknown as Recipe
}
