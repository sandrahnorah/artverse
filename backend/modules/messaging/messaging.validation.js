import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID.');

const secureUrl = z.string()
  .trim()
  .url()
  .max(1000)
  .refine(value => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Attachments must use HTTPS URLs.');

export const startConversationSchema = z.object({
  recipientId: objectId,
  context: z.object({
    type: z.enum(['general', 'product', 'service', 'order', 'commission']).default('general'),
    referenceId: z.string().trim().max(120).default(''),
    title: z.string().trim().max(200).default('')
  }).optional()
}).strict();

export const createMessageSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  attachments: z.array(z.object({
    type: z.enum(['image', 'file']),
    url: secureUrl,
    name: z.string().trim().max(180).default('')
  }).strict()).max(5).default([])
}).strict();

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
  before: z.string().datetime().optional()
});
