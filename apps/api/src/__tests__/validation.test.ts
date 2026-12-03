import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { errorResponseSchema } from '@remotebpo/shared'
import { validate, validated } from '../middleware/validate'
import { buildApp } from './helpers'

const body = z.object({ email: z.email(), password: z.string().min(10), tags: z.array(z.string()).max(2).default([]) })
const query = z.object({ page: z.coerce.number().int().min(1).default(1) })
const params = z.object({ id: z.uuid() })

const app = buildApp({
  extend({ v1, registry }) {
    // Through the documented-route helper (validation attached automatically).
    registry.for(v1, '/api/v1')(
      {
        method: 'post',
        path: '/test/items/:id',
        summary: 'Validation test route',
        tags: ['Test'],
        request: { body, query, params },
        responses: { 200: { description: 'ok' } },
      },
      (req, res) => {
        res.json({
          body: validated(req, 'body', body),
          query: validated(req, 'query', query),
          params: validated(req, 'params', params),
        })
      },
    )
    // And the bare middleware.
    v1.get('/test/search', validate({ query }), (req, res) => {
      res.json(validated(req, 'query', query))
    })
  },
})

const ID = '9b2f7c1e-3a4d-4e5f-8a6b-7c8d9e0f1a2b'

describe('validate()', () => {
  it('returns 400 validation_error with per-field messages in the standard shape', async () => {
    const res = await request(app)
      .post(`/api/v1/test/items/not-a-uuid?page=0`)
      .send({ email: 'nope', password: 'short', tags: ['a', 'b', 'c'] })

    expect(res.status).toBe(400)
    const { error } = errorResponseSchema.parse(res.body)
    expect(error.code).toBe('validation_error')
    expect(error.message).toBe('Invalid request')
    expect(Object.keys(error.fields ?? {}).sort()).toEqual(['email', 'params.id', 'password', 'query.page', 'tags'])
    expect(error.fields?.email?.[0]).toMatch(/email/i)
  })

  it('rejects a missing body as a field error, not a crash', async () => {
    const res = await request(app).post(`/api/v1/test/items/${ID}`)
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['email', 'password'])
  })

  it('passes parsed values (defaults and coercion applied) to the handler', async () => {
    const res = await request(app)
      .post(`/api/v1/test/items/${ID}?page=3`)
      .send({ email: 'someone@example.com', password: 'long-enough-pw' })
    expect(res.status).toBe(200)
    expect(res.body.query).toEqual({ page: 3 })
    expect(res.body.params).toEqual({ id: ID })
    expect(res.body.body.tags).toEqual([])
  })

  it('works as standalone middleware', async () => {
    expect((await request(app).get('/api/v1/test/search')).body).toEqual({ page: 1 })
    const bad = await request(app).get('/api/v1/test/search?page=abc')
    expect(bad.status).toBe(400)
    expect(bad.body.error.fields['query.page']).toHaveLength(1)
  })
})
