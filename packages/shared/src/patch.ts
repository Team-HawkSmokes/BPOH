import { z } from 'zod'

/**
 * Partial-update ("PATCH") schema for an object schema.
 *
 * Zod 4's `.partial()` keeps each field's `.default()`, so parsing `{ salaryMax: 750 }` would also
 * return `description: ''`, `responsibilities: []` and every other default, and an update built
 * from it would wipe fields the client never sent. This strips the defaults first, so the parsed
 * value contains exactly the keys the client provided (still validated and transformed).
 */
export function patchOf<T extends z.ZodObject>(schema: T): ReturnType<T['partial']> {
  const shape: Record<string, z.ZodType> = {}
  for (const [key, field] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
    shape[key] = withoutDefault(field).optional()
  }
  return z.object(shape) as unknown as ReturnType<T['partial']>
}

function withoutDefault(field: z.ZodType): z.ZodType {
  let current = field
  // `.optional().default(x)` and `.default(x)` both wrap the inner type in a ZodDefault.
  while (current instanceof z.ZodDefault || current instanceof z.ZodOptional) {
    current = current.unwrap() as z.ZodType
  }
  return current
}
