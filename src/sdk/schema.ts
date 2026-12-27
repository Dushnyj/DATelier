import type { Cells, Field, Schema } from '../sdk.ts'
import { bgraOrder, fields, isSerializedField, numbers, u32 } from '../model.ts'
import { isTextProfile } from '../profiles.ts'
import { getStructuredProfile, isStructuredProfile } from '../structuredProfiles.ts'
import { structuredFieldSize, type StructuredValue } from '../structuredTable.ts'
import { problem } from './validation.ts'

export function schemaFor(profile: string): Schema {
  if (isStructuredProfile(profile)) {
    const definition = getStructuredProfile(profile)
    const fixedRows = definition.singleRecord ? 1 : (definition.recordCount ?? definition.fixedRows)
    return {
      profile,
      kind: 'structured',
      fields: definition.fields,
      keyFields: definition.keyFields,
      fixedRows,
      canResize: fixedRows === undefined && !definition.fields.some((field) => field.virtual),
    }
  }
  if (isTextProfile(profile))
    return {
      profile,
      kind: 'text',
      keyFields: ['id'],
      canResize: true,
      fields: [
        { key: 'id', kind: 'uint' },
        { key: 'text', kind: 'text' },
        { key: 'mode', kind: 'mode' },
        { key: 'terminated', kind: 'boolean' },
      ],
    }
  if (profile === 'systemmsg') {
    const columns = fields
      .filter((key) => isSerializedField(key, 'Interlude'))
      .map((key): Field => {
        const kind = bgraOrder.some((k) => k === key)
          ? 'byte'
          : numbers.some((k) => k === key)
            ? 'uint'
            : key.endsWith('Mode')
              ? 'mode'
              : 'text'
        return { key, kind }
      })
    return { profile, kind: 'systemmsg', fields: columns, keyFields: ['id'], canResize: true }
  }
  throw problem('UNKNOWN_PROFILE', 'open', 'Unknown table profile: ' + profile)
}

export function checkFields(schema: Schema, cells: Cells, use: 'select' | 'update' | 'add') {
  const stage = use === 'select' ? 'select' : 'validate'
  for (const [key, value] of Object.entries(cells)) {
    const field = schema.fields.find((f) => f.key === key)
    if (!field) throw problem('UNKNOWN_FIELD', stage, 'Unknown field: ' + key)
    if (field.virtual || (use === 'update' && schema.keyFields.includes(key)))
      throw problem('READ_ONLY_FIELD', stage, 'Cannot use a virtual field or edit a key: ' + key)
    const fail = (): never => {
      throw problem('INVALID_VALUE', stage, 'Invalid value for ' + key)
    }
    if (isStructuredProfile(schema.profile)) {
      const physical = getStructuredProfile(schema.profile).fields.find((f) => f.key === key)!
      if (value !== null || !physical.when) structuredFieldSize(physical, value as StructuredValue, fail)
    } else {
      switch (field.kind) {
        case 'text':
          if (typeof value !== 'string') fail()
          break
        case 'mode':
          if (value !== 'a' && value !== 'u') fail()
          break
        case 'boolean':
          if (typeof value !== 'boolean') fail()
          break
        case 'uint':
          if (!u32(value)) fail()
          break
        case 'byte':
          if (!u32(value) || value > 255) fail()
          break
      }
    }
  }
  if (use === 'add' && Object.keys(cells).length !== schema.fields.length)
    throw problem('INCOMPLETE_ROW', 'validate', 'Adding requires all physical fields.')
}
