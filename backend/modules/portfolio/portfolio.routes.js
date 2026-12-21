
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';

import User from '../identity/user.model.js';
import Project from './project.model.js';
import { StudioWorkspace } from '../studio/studio.model.js';
import {
  requireAuth,
  requirePermission
} from '../../middleware/authorization.js';
import { PERMISSIONS, hasPermission } from '../identity/permissions.js';
import { recordAudit } from '../../services/audit.service.js';

const router = Router();

const secureUrl = z.string().trim().max(1000).refine(
  value => value === '' || /^https:\/\//i.test(value),
  'Only HTTPS URLs are accepted'
);

const mediaSchema = z.object({
  type: z.enum(['image', 'video']),
  url: secureUrl.refine(value => value.length > 0),
  caption: z.string().trim().max(200).optional()
}).strict();

const linkSchema = z.object({
  label: z.string().trim().min(1).max(60),
  url: secureUrl.refine(value => value.length > 0)
}).strict();

const caseStudySchema = z.object({
  problem: z.string().trim().max(3000).optional(),
  concept: z.string().trim().max(3000).optional(),
  process: z.string().trim().max(5000).optional(),
  solution: z.string().trim().max(3000).optional(),
  outcome: z.string().trim().max(3000).optional()
}).strict();

const projectFields = {
  title: z.string().trim().min(3).max(120),
  summary: z.string().trim().max(300).optional(),
  description: z.string().trim().max(10000).optional(),
  category: z.string().trim().max(60).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  tools: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  role: z.string().trim().max(120).optional(),
  coverUrl: secureUrl.optional(),
  media: z.array(mediaSchema).max(20).optional(),
  caseStudy: caseStudySchema.optional(),
  links: z.array(linkSchema).max(10).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  visibility: z.enum(['private', 'public']).optional(),
  featured: z.boolean().optional()
};

const createSchema = z.object(projectFields).strict();
const updateSchema = z.object(
  Object.fromEntries(
    Object.entries(projectFields).map(([key, schema]) => [key, schema.optional()])
  )
).strict();

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function publicProject(project) {
  return {
    id: project._id.toString(),
    title: project.title,
    summary: project.summary,
    description: project.description,
    category: project.category,
    tags: project.tags,
    tools: project.tools,
    role: project.role,
    coverUrl: project.coverUrl,
    media: project.media,
    caseStudy: project.caseStudy,
    links: project.links,
    featured: project.featured,
    publishedAt: project.publishedAt,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

async function auditProject(req, action, project) {
  try {
    await recordAudit(req, {
      action,
      outcome: 'success',
      targetType: 'portfolio_project',
      targetId: project._id.toString(),
      metadata: {
        title: project.title,
        status: project.status,
        visibility: project.visibility
      }
    });
  } catch (error) {
    // Do not pretend a committed database write was rolled back.
    console.error('[ARTVERSE PORTFOLIO AUDIT FAILURE]', error.message);
  }
}

// List only the signed-in creator's own projects.
router.get(
  '/projects',
  requireAuth,
  requirePermission(PERMISSIONS.PROFILE_READ),
  async (req, res) => {
    const projects = await Project.find({
      ownerId: req.authUser.id
    }).sort({ updatedAt: -1 }).lean();

    return res.json({
      success: true,
      projects: projects.map(project => ({
        ...project,
        id: project._id.toString()
      }))
    });
  }
);

// Create a private draft. Ownership is assigned by the server.
router.post(
  '/projects',
  requireAuth,
  requirePermission(PERMISSIONS.PORTFOLIO_CREATE),
  async (req, res) => {
    const parsed = createSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid project information',
        details: parsed.error.flatten().fieldErrors
      });
    }

    const data = parsed.data;
    data.status = 'draft';
    data.visibility = 'private';
    data.featured = false;

    const project = await Project.create({
      ...data,
      ownerId: req.authUser.id
    });

    await auditProject(req, 'portfolio.project.created', project);

    return res.status(201).json({
      success: true,
      message: 'Project draft created',
      project: publicProject(project)
    });
  }
);

// Update only a project belonging to the authenticated creator.
router.patch(
  '/projects/:id',
  requireAuth,
  requirePermission(PERMISSIONS.PORTFOLIO_UPDATE_OWN),
  async (req, res) => {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false, error: 'Invalid project ID'
      });
    }

    const parsed = updateSchema.safeParse(req.body);

    if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or empty project update',
        details: parsed.success ? undefined : parsed.error.flatten().fieldErrors
      });
    }

    const project = await Project.findOne({
      _id: req.params.id,
      ownerId: req.authUser.id
    });

    if (!project) {
      return res.status(404).json({
        success: false, error: 'Project not found'
      });
    }

    const changes = parsed.data;

    if (
      changes.status === 'published' &&
      !hasPermission(req.authUser.roles || [], PERMISSIONS.PORTFOLIO_PUBLISH)
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to publish projects'
      });
    }

    if (changes.status === 'published') {
      changes.visibility = changes.visibility || project.visibility;
      project.publishedAt = project.publishedAt || new Date();
    } else if (changes.status === 'draft') {
      project.publishedAt = null;
    }

    for (const [key, value] of Object.entries(changes)) {
      project[key] = value;
    }

    await project.save();
    await auditProject(req, 'portfolio.project.updated', project);

    return res.json({
      success: true,
      message: 'Project updated',
      project: publicProject(project)
    });
  }
);

// Delete only the authenticated creator's own project.
router.delete(
  '/projects/:id',
  requireAuth,
  requirePermission(PERMISSIONS.PORTFOLIO_DELETE_OWN),
  async (req, res) => {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false, error: 'Invalid project ID'
      });
    }

    const linkedWorkspace = await StudioWorkspace.exists({
      portfolioProjectId: req.params.id,
      ownerId: req.authUser.id
    });

    if (linkedWorkspace) {
      return res.status(409).json({
        success: false,
        error: 'This portfolio project is connected to an ARTVERSE Studio workspace and cannot be deleted while the workspace is active.'
      });
    }

    const project = await Project.findOneAndDelete({
      _id: req.params.id,
      ownerId: req.authUser.id
    });

    if (!project) {
      return res.status(404).json({
        success: false, error: 'Project not found'
      });
    }

    await auditProject(req, 'portfolio.project.deleted', project);

    return res.json({
      success: true,
      message: 'Project deleted'
    });
  }
);

// Public portfolio: active creator + published + public projects only.
router.get('/public/:username', async (req, res) => {
  const username = String(req.params.username || '')
    .trim()
    .toLowerCase();

  const user = await User.findOne({
    username,
    status: 'active'
  }).select('_id displayName username profile createdAt');

  if (!user) {
    return res.status(404).json({
      success: false, error: 'Public portfolio not found'
    });
  }

  const projects = await Project.find({
    ownerId: user._id,
    status: 'published',
    visibility: 'public'
  }).sort({ featured: -1, publishedAt: -1 }).lean();

  return res.json({
    success: true,
    portfolio: {
      displayName: user.displayName,
      username: user.username,
      profile: user.profile || {},
      memberSince: user.createdAt,
      projects: projects.map(project => ({
        id: project._id.toString(),
        title: project.title,
        summary: project.summary,
        description: project.description,
        category: project.category,
        tags: project.tags,
        tools: project.tools,
        role: project.role,
        coverUrl: project.coverUrl,
        media: project.media,
        caseStudy: project.caseStudy,
        links: project.links,
        featured: project.featured,
        publishedAt: project.publishedAt
      }))
    }
  });
});

export default router;
