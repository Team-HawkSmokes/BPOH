import { z } from 'zod'

/** Error body returned by every API error (BUILD_SPEC §10). */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  }),
})
export type ErrorResponse = z.infer<typeof errorResponseSchema>

export const healthResponseSchema = z.object({ status: z.literal('ok') })
export const readyResponseSchema = z.object({ status: z.literal('ready') })
export const notReadyResponseSchema = z.object({ status: z.literal('unavailable') })
