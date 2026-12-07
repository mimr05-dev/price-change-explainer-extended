// Read and check a request body or query with a zod schema, with readable error messages
import type { H3Event } from 'h3'
import { createError, getQuery, readBody } from 'h3'
import type { z } from 'zod'
import { firstError } from './schemas'
import { WorkflowError } from './prices'

export async function body<T extends z.ZodTypeAny>(event: H3Event, schema: T): Promise<z.infer<T>> {
  let raw: unknown
  try { raw = await readBody(event) } catch { throw createError({ statusCode: 400, statusMessage: 'The request could not be read.' }) }
  const r = schema.safeParse(raw ?? {})
  if (!r.success) throw createError({ statusCode: 400, statusMessage: firstError(r.error) })
  return r.data
}

export function query<T extends z.ZodTypeAny>(event: H3Event, schema: T): z.infer<T> {
  const r = schema.safeParse(getQuery(event))
  if (!r.success) throw createError({ statusCode: 400, statusMessage: firstError(r.error) })
  return r.data
}

export function idParam(event: H3Event): number {
  const id = Number(event.context.params?.id)
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 404, statusMessage: 'Not found.' })
  return id
}

export function workflow<T>(fn: () => T): T {
  try { return fn() } catch (e) {
    if (e instanceof WorkflowError) throw createError({ statusCode: e.status, statusMessage: e.message })
    throw e
  }
}
