import { describe, expect, it } from 'vitest'
import { rowToJob, type JobRow } from '../features/data'

describe('job language API mapping', () => {
  it('normalizes legacy and incomplete JSON without changing stored values', () => {
    const required_languages = [{ code: 'en', min_proficiency: 'C1' }, { code: 'es', minProficiency: 'native' }, { code: 'fr' }]
    const result = rowToJob({ required_languages, created_at: new Date() } as JobRow)
    expect(result.requiredLanguages).toEqual([{ code: 'en', minProficiency: 'C1' }, { code: 'es', minProficiency: 'native' }, { code: 'fr' }])
    expect(required_languages[0]).toEqual({ code: 'en', min_proficiency: 'C1' })
  })
})
