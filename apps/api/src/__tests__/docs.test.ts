import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { errorResponseSchema } from '@remotebpo/shared'
import { z } from 'zod'
import { buildApp, signToken, users } from './helpers'

const app = buildApp({
  extend({ v1, auth, registry }) {
    registry.for(v1, '/api/v1')(
      {
        method: 'post',
        path: '/test/things/:id',
        summary: 'Documented protected test route',
        tags: ['Test'],
        auth: true,
        request: { params: z.object({ id: z.uuid() }), body: z.object({ name: z.string().min(1) }) },
        responses: { 200: { description: 'ok', schema: z.object({ ok: z.boolean() }) } },
      },
      ...auth.protect('employer'),
      (_req, res) => {
        res.json({ ok: true })
      },
    )
  },
})

describe('OpenAPI docs', () => {
  it('serves an OpenAPI 3.1 document with every mounted route and the error schema', async () => {
    const res = await request(app).get('/api/v1/openapi.json')
    expect(res.status).toBe(200)
    const doc = res.body
    expect(doc.openapi).toBe('3.1.0')
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/health', '/ready', '/api/v1/csrf', '/api/v1/test/things/{id}']),
    )
    expect(doc.components.schemas.ErrorResponse.properties.error.required).toEqual(['code', 'message'])

    const op = doc.paths['/api/v1/test/things/{id}'].post
    expect(op.parameters).toEqual([expect.objectContaining({ name: 'id', in: 'path', required: true })])
    expect(op.requestBody.content['application/json'].schema.required).toEqual(['name'])
    expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '401', '403', '500'])
    expect(op.responses['401'].content['application/json'].schema).toEqual({ $ref: '#/components/schemas/ErrorResponse' })
    expect(op.security).toEqual([{ bearerAuth: [] }, { cookieAuth: [], csrfHeader: [] }])
  })

  it('serves Swagger UI at /api/v1/docs with locally hosted assets', async () => {
    const page = await request(app).get('/api/v1/docs/')
    expect(page.status).toBe(200)
    expect(page.headers['content-type']).toMatch(/text\/html/)
    expect(page.text).toContain('swagger-ui-bundle.js')
    expect(page.headers['content-security-policy']).not.toContain('upgrade-insecure-requests')

    const redirect = await request(app).get('/api/v1/docs')
    expect([200, 301]).toContain(redirect.status)

    const init = await request(app).get('/api/v1/docs/swagger-ui-init.js')
    expect(init.status).toBe(200)
    expect(init.text).toContain('/api/v1/openapi.json')

    const bundle = await request(app).get('/api/v1/docs/swagger-ui-bundle.js')
    expect(bundle.status).toBe(200)
  })
})

describe('one error shape for validation, auth and 404 errors', () => {
  it('returns { error: { code, message, fields? } } everywhere', async () => {
    const employer = `Bearer ${await signToken(users.employer)}`
    const responses = {
      validation: await request(app).post('/api/v1/test/things/nope').set('Authorization', employer).send({}),
      unauthenticated: await request(app).post('/api/v1/test/things/nope').send({}),
      forbidden: await request(app)
        .post('/api/v1/test/things/9b2f7c1e-3a4d-4e5f-8a6b-7c8d9e0f1a2b')
        .set('Authorization', `Bearer ${await signToken(users.candidate)}`)
        .send({ name: 'x' }),
      notFound: await request(app).get('/api/v1/nope'),
    }

    expect(responses.validation.status).toBe(400)
    expect(responses.unauthenticated.status).toBe(401)
    expect(responses.forbidden.status).toBe(403)
    expect(responses.notFound.status).toBe(404)

    for (const [name, res] of Object.entries(responses)) {
      const parsed = errorResponseSchema.strict().safeParse(res.body)
      expect(parsed.success, name).toBe(true)
      expect(Object.keys(res.body.error).every((k) => ['code', 'message', 'fields'].includes(k)), name).toBe(true)
    }
    expect(responses.validation.body.error.fields).toEqual({
      'params.id': expect.any(Array),
      name: expect.any(Array),
    })

    // Printed so the evidence run shows real bodies.
    process.stdout.write(
      `${JSON.stringify(Object.fromEntries(Object.entries(responses).map(([k, r]) => [k, { status: r.status, body: r.body }])), null, 2)}
`,
    )
  })
})
