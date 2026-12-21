import mongoose from 'mongoose';
import { z } from 'zod';
import { STUDIO_WORKSPACE_ROLES } from './studio.permissions.js';

const objectId = z.string().refine(value => mongoose.isValidObjectId(value), 'Invalid ID');
const secureUrl = z.string().trim().min(1).max(1000).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}, 'Only valid HTTPS URLs without embedded credentials are accepted');
const dateValue = z.union([z.string().datetime(), z.null()]);

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
}).passthrough();

export const workspaceCreateSchema = z.object({
  portfolioProjectId: objectId,
  title: z.string().trim().min(3).max(120).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  deadline: dateValue.optional()
}).strict();

export const workspaceUpdateSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  stage: z.enum(['discovery', 'concept', 'design', 'review', 'revision', 'complete']).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  deadline: dateValue.optional()
}).strict();

export const briefSchema = z.object({
  goals: z.string().trim().max(5000).optional(),
  audience: z.string().trim().max(2000).optional(),
  deliverables: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
  constraints: z.string().trim().max(3000).optional(),
  internalNotes: z.string().trim().max(5000).optional()
}).strict();

export const invitationSchema = z.object({
  email: z.string().trim().email().max(254),
  role: z.enum([STUDIO_WORKSPACE_ROLES.COLLABORATOR, STUDIO_WORKSPACE_ROLES.CLIENT]),
  expiresInHours: z.coerce.number().int().min(1).max(168).default(72)
}).strict();

export const acceptInvitationSchema = z.object({ token: z.string().min(40).max(200) }).strict();

export const taskCreateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(3000).optional(),
  status: z.enum(['todo', 'in_progress', 'blocked', 'done']).default('todo'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  dueAt: dateValue.optional(),
  assigneeId: objectId.nullable().optional(),
  privateNotes: z.string().trim().max(3000).optional()
}).strict();

export const taskUpdateSchema = taskCreateSchema.partial().strict();

export const mediaCreateSchema = z.object({
  type: z.enum(['image', 'video', 'document', 'link']),
  url: secureUrl,
  title: z.string().trim().min(1).max(160),
  version: z.coerce.number().int().min(1).max(9999).default(1),
  visibility: z.enum(['internal', 'client']).default('client')
}).strict();

export const submissionSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  mediaIds: z.array(objectId).max(30).default([])
}).strict();

export const reviewSchema = z.object({
  decision: z.enum(['approved', 'changes_requested']),
  feedback: z.string().trim().max(3000).default(''),
  privateNotes: z.string().trim().max(3000).default('')
}).strict();