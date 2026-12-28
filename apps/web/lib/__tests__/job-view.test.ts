import { describe, expect, it } from 'vitest'
import { requiredLanguagesText, strongestLanguage } from '../job-view'

describe('job language labels', () => {
  it('ranks valid levels above missing levels without mutating the source', () => {
    const requiredLanguages = [{ code: 'fr' }, { code: 'en', minProficiency: 'C1' as const }, { code: 'es', minProficiency: 'B2' as const }]
    expect(strongestLanguage({ requiredLanguages })).toBe('English C1')
    expect(requiredLanguages[0]?.code).toBe('fr')
  })
  it('renders missing levels and empty language lists truthfully', () => {
    expect(strongestLanguage({ requiredLanguages: [{ code: 'en' }] })).toBe('English')
    expect(strongestLanguage({ requiredLanguages: [] })).toBe('Language not specified')
    expect(requiredLanguagesText(null)).toBe('')
  })
  it('formats legacy keys, native levels and unknown language codes consistently', () => {
    expect(requiredLanguagesText([{ code: 'en', min_proficiency: 'C1' }, { code: 'es', minProficiency: 'native' }, { code: 'si', minProficiency: null }])).toBe('English C1, Spanish Native, SI')
  })
})
