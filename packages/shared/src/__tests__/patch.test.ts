import { describe, expect, it } from 'vitest'
import { candidateProfilePatchSchema } from '../candidates'
import { jobPatchSchema } from '../jobs'
import { savedSearchPatchSchema } from '../messaging'

describe('PATCH schemas keep only the fields that were sent', () => {
  it('job patch does not inject defaults for omitted fields', () => {
    expect(jobPatchSchema.parse({ salaryMax: 750 })).toEqual({ salaryMax: 750 })
  })

  it('candidate profile patch does not reset languages, skills or tools', () => {
    expect(candidateProfilePatchSchema.parse({ headline: 'Chat support lead' })).toEqual({ headline: 'Chat support lead' })
  })

  it('saved search patch does not reset filters', () => {
    expect(savedSearchPatchSchema.parse({ alertFrequency: 'weekly' })).toEqual({ alertFrequency: 'weekly' })
  })

  it('still validates and transforms the fields that were sent', () => {
    expect(() => jobPatchSchema.parse({ salaryMax: -1 })).toThrow()
    expect(candidateProfilePatchSchema.parse({ skills: ['Chat', 'Chat', ' Email '] }).skills).toEqual(['Chat', 'Email'])
  })
})
