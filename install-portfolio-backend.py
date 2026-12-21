from pathlib import Path

def write(path, content):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists():
        backup = p.with_name(p.name + ".portfolio-backup")
        if not backup.exists():
            backup.write_text(p.read_text())
    p.write_text(content)
    print("PASS:", path)

# 1. Correct session-based authorization
write("backend/middleware/authorization.js", r'''
import {
  hasAnyRole,
  hasPermission
} from '../modules/identity/permissions.js';

import User from '../modules/identity/user.model.js';
import { recordAudit } from '../services/audit.service.js';

async function auditDenial(req, action, reason) {
  try {
    await recordAudit(req, {
      action,
      outcome: 'denied',
      targetType: 'authorization',
      targetId: req.originalUrl || req.path,
      metadata: { method: req.method, reason }
    });
    return true;
  } catch (error) {
    console.error('[ARTVERSE SECURITY AUDIT FAILURE]', error.message);
    return false;
  }
}

function auditFailureResponse(res) {
  return res.status(500).json({
    success: false,
    message: 'Security audit service unavailable. Request rejected.'
  });
}

export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      const logged = await auditDenial(
        req, 'authorization.authentication.denied',
        'Missing authenticated session'
      );
      if (!logged) return auditFailureResponse(res);

      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    // Always load current account status and roles from MongoDB.
    const user = await User.findById(userId)
      .select('_id displayName email roles status');

    if (!user || user.status !== 'active') {
      const logged = await auditDenial(
        req, 'authorization.account_status.denied',
        'Account missing or inactive'
      );
      if (!logged) return auditFailureResponse(res);

      return res.status(403).json({
        success: false,
        message: 'This account is not active.'
      });
    }

    req.authUser = {
      id: user._id.toString(),
      _id: user._id,
      displayName: user.displayName,
      email: user.email,
      roles: user.roles,
      status: user.status
    };

    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      if (!req.authUser) {
        const logged = await auditDenial(
          req, 'authorization.role.denied',
          'Authentication middleware missing'
        );
        if (!logged) return auditFailureResponse(res);

        return res.status(401).json({
          success: false,
          message: 'Authentication required.'
        });
      }

      if (!hasAnyRole(req.authUser.roles || [], allowedRoles)) {
        const logged = await auditDenial(
          req, 'authorization.role.denied',
          'Required role not assigned'
        );
        if (!logged) return auditFailureResponse(res);

        return res.status(403).json({
          success: false,
          message: 'You do not have the required role.'
        });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      if (!req.authUser) {
        const logged = await auditDenial(
          req, 'authorization.permission.denied',
          'Authentication middleware missing'
        );
        if (!logged) return auditFailureResponse(res);

        return res.status(401).json({
          success: false,
          message: 'Authentication required.'
        });
      }

      if (!hasPermission(req.authUser.roles || [], permission)) {
        const logged = await auditDenial(
          req, 'authorization.permission.denied',
          `Missing permission: ${permission}`
        );
        if (!logged) return auditFailureResponse(res);

        return res.status(403).json({
          success: false,
          message: 'You do not have permission to perform this action.'
        });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
''')

# 2. Add portfolio permissions to the central registry and default member.
p = Path("backend/modules/identity/permissions.js")
s = p.read_text()

if "PORTFOLIO_CREATE:" not in s:
    s = s.replace(
        "  PROFILE_UPDATE: 'profile.update',",
        """  PROFILE_UPDATE: 'profile.update',

  PORTFOLIO_CREATE: 'portfolio.create',
  PORTFOLIO_UPDATE_OWN: 'portfolio.update.own',
  PORTFOLIO_DELETE_OWN: 'portfolio.delete.own',
  PORTFOLIO_PUBLISH: 'portfolio.publish',"""
    )

    s = s.replace(
        "    PERMISSIONS.PROFILE_UPDATE\n  ],",
        """    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.PORTFOLIO_CREATE,
    PERMISSIONS.PORTFOLIO_UPDATE_OWN,
    PERMISSIONS.PORTFOLIO_DELETE_OWN,
    PERMISSIONS.PORTFOLIO_PUBLISH
  ],""",
        1
    )

    p.write_text(s)
    print("PASS: Portfolio permissions registered")
else:
    print("PASS: Portfolio permissions already registered")

# 3. Portfolio project model
write("backend/modules/portfolio/project.model.js", r'''
import mongoose from 'mongoose';

const mediaSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['image', 'video'],
    required: true
  },
  url: {
    type: String,
    required: true,
    maxlength: 1000
  },
  caption: {
    type: String,
    trim: true,
    maxlength: 200,
    default: ''
  }
}, { _id: true });

const linkSchema = new mongoose.Schema({
  label: {
    type: String,
    trim: true,
    maxlength: 60,
    required: true
  },
  url: {
    type: String,
    maxlength: 1000,
    required: true
  }
}, { _id: false });

const caseStudySchema = new mongoose.Schema({
  problem: { type: String, maxlength: 3000, default: '' },
  concept: { type: String, maxlength: 3000, default: '' },
  process: { type: String, maxlength: 5000, default: '' },
  solution: { type: String, maxlength: 3000, default: '' },
  outcome: { type: String, maxlength: 3000, default: '' }
}, { _id: false });

const projectSchema = new mongoose.Schema({
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
    index: true
  },

  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 120
  },

  summary: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ''
  },

  description: {
    type: String,
    trim: true,
    maxlength: 10000,
    default: ''
  },

  category: {
    type: String,
    trim: true,
    maxlength: 60,
    default: 'Other'
  },

  tags: {
    type: [String],
    default: [],
    validate: value => value.length <= 20
  },

  tools: {
    type: [String],
    default: [],
    validate: value => value.length <= 20
  },

  role: {
    type: String,
    trim: true,
    maxlength: 120,
    default: ''
  },

  coverUrl: {
    type: String,
    maxlength: 1000,
    default: ''
  },

  media: {
    type: [mediaSchema],
    default: [],
    validate: value => value.length <= 20
  },

  caseStudy: {
    type: caseStudySchema,
    default: () => ({})
  },

  links: {
    type: [linkSchema],
    default: [],
    validate: value => value.length <= 10
  },

  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
    index: true
  },

  visibility: {
    type: String,
    enum: ['private', 'public'],
    default: 'private',
    index: true
  },

  featured: {
    type: Boolean,
    default: false
  },

  publishedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  versionKey: false
});

projectSchema.index({ ownerId: 1, updatedAt: -1 });
projectSchema.index({
  ownerId: 1,
  status: 1,
  visibility: 1,
  featured: -1
});

export default mongoose.model('PortfolioProject', projectSchema);
''')

# 4. Portfolio routes
write("backend/modules/portfolio/portfolio.routes.js", r'''
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';

import User from '../identity/user.model.js';
import Project from './project.model.js';
import {
  requireAuth,
  requirePermission
} from '../../middleware/authorization.js';
import { PERMISSIONS } from '../identity/permissions.js';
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
''')

# 5. Mount the new module.
app = Path("backend/app.js")
s = app.read_text()

if "portfolioRoutes" not in s:
    s = s.replace(
        "import adminRoutes from './modules/identity/admin.routes.js';",
        "import adminRoutes from './modules/identity/admin.routes.js';\n"
        "import portfolioRoutes from './modules/portfolio/portfolio.routes.js';"
    )
    s = s.replace(
        "app.use('/api/v1/admin', adminRoutes);",
        "app.use('/api/v1/admin', adminRoutes);\n"
        "app.use('/api/v1/portfolio', portfolioRoutes);"
    )
    app.write_text(s)
    print("PASS: Portfolio API mounted")
else:
    print("PASS: Portfolio API already mounted")

print("\nPORTFOLIO BACKEND FILES CREATED")
