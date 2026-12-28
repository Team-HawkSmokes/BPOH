import { describe, expect, it } from 'vitest'
import { jobFacts, normalizeRequiredLanguages, requiredLanguageSchema, requiredLanguageText } from '../jobs'

describe('required language response normalization', () => {
  it('maps legacy JSON keys and preserves canonical values', () => {
    expect(normalizeRequiredLanguages([{ code: 'en', min_proficiency: 'C1' }, { code: 'es', minProficiency: 'B2' }])).toEqual([
      { code: 'en', minProficiency: 'C1' }, { code: 'es', minProficiency: 'B2' },
    ])
  })
  it.each([undefined, null, '', 'unknown', 'undefined'])('omits invalid or missing proficiency %s', (minProficiency) => {
    const languages = normalizeRequiredLanguages([{ code: 'en', minProficiency }])
    expect(languages).toEqual([{ code: 'en' }])
    expect(requiredLanguageText(languages[0]!, 'English')).toBe('English')
  })
  it('does not overwrite a canonical proficiency with a legacy value', () => {
    expect(normalizeRequiredLanguages([{ code: 'en', minProficiency: 'B2', min_proficiency: 'C1' }])[0]?.minProficiency).toBe('B2')
  })
  it.each([null, undefined, {}, [null, {}, { code: null }]])('handles absent or invalid languages: %j', (value) => {
    expect(normalizeRequiredLanguages(value)).toEqual([])
  })
  it.each(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native'])('retains valid proficiency %s', (minProficiency) => {
    const language = normalizeRequiredLanguages([{ code: 'en', minProficiency }])[0]!
    expect(requiredLanguageText(language, 'English')).toBe(`English ${minProficiency === 'native' ? 'Native' : minProficiency}`)
  })
  it('keeps write validation strict and shared facts free of missing-value labels', () => {
    expect(requiredLanguageSchema.safeParse({ code: 'en' }).success).toBe(false)
    expect(jobFacts({ requiredLanguages: [{ code: 'en' }] }).language).toBe('EN')
  })
})
