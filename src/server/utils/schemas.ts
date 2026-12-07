// Every input is checked on the server with these schemas. The page checks the same rules first
import { z } from 'zod'

const money = z.string().trim()
  .regex(/^\d{1,9}(\.\d{1,4})?$/, 'Price must be a number with up to 4 decimals, for example 12.3456.')
  .refine(v => Number(v) > 0, 'Price must be more than zero.')

export const CURRENCIES = ['MYR', 'USD', 'EUR', 'CNY'] as const

export const submissionSchema = z.object({
  material: z.string().trim().regex(/^\d{1,18}$/, 'Choose an item.'),
  price: money,
  currency: z.enum(CURRENCIES, { message: 'Choose a currency.' }),
  per: z.coerce.number().refine(v => [1, 100, 1000].includes(v), 'Price per must be 1, 100 or 1000 units.'),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be a date.')
    .refine(v => !Number.isNaN(Date.parse(v + 'T00:00:00Z')), 'Effective date is not a real date.'),
  reason: z.string().trim().min(5, 'Please give the reason for the price (at least 5 characters).')
    .max(500, 'Please keep the reason under 500 characters.'),
}).strict()

export const decisionSchema = z.object({
  note: z.string().trim().max(500).optional().default(''),
}).strict()

export const rejectSchema = z.object({
  note: z.string().trim().min(5, 'Please give the reason for rejecting (at least 5 characters).').max(500),
}).strict()

export const loginSchema = z.object({
  email: z.string().trim().email('Enter your email address.').max(200),
  password: z.string().min(1, 'Enter your password.').max(200),
}).strict()

export const passwordChangeSchema = z.object({
  current: z.string().min(1).max(200),
  next: z.string().min(12, 'Password must be at least 12 characters.').max(200),
}).strict()

export const userCreateSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(200),
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  role: z.enum(['supplier', 'item_manager', 'procurement', 'admin']),
  vendor: z.string().trim().regex(/^\d{1,10}$/).optional().nullable(),
  password: z.string().min(12, 'Initial password must be at least 12 characters.').max(200),
}).strict()

export const userUpdateSchema = z.object({
  disabled: z.boolean().optional(),
  unlock: z.boolean().optional(),
}).strict()

export const recostQuerySchema = z.object({
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  includePending: z.enum(['0', '1']).optional(),
})

export const setupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(100),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  password: z.string().min(12, 'Password must be at least 12 characters.').max(200),
  LLM_API_KEY: z.string().trim().max(300).optional().default(''),
  LLM_MODEL: z.string().trim().max(100).optional().default(''),
  EXPORTS_DIR: z.string().trim().max(500).optional().default(''),
  COMPANY_DIR: z.string().trim().max(500).optional().default(''),
  useSample: z.boolean().optional().default(false),
}).strict()

export function firstError(e: z.ZodError) {
  return e.issues.map(i => i.message).join(' ')
}
