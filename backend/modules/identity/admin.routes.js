import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';

import User from './user.model.js';
import AuditLog from './audit.model.js';
import { requireAuth, requirePermission } from '../../middleware/authorization.js';
import { recordAudit } from '../../services/audit.service.js';

const router = express.Router();

const VALID_ROLES = [
  'member',
  'artist',
  'designer',
  'student',
  'instructor',
  'client',
  'seller',
  'agency',
  'curator',
  'moderator',
  'administrator',
  'super_administrator'
];

const isSuperAdmin = (user) =>
  Array.isArray(user?.roles) &&
  user.roles.includes('super_administrator');

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function audit(req, event) {
  try {
    await recordAudit(req, event);
  } catch (error) {
    console.error('Admin audit recording failed:', error.message);
  }
}

async function protectLastSuperAdmin(target, nextStatus = null, nextRoles = null) {
  const currentlySuper = target.roles.includes('super_administrator');
  const remainsSuper = nextRoles
    ? nextRoles.includes('super_administrator')
    : currentlySuper;

  const remainsActive = nextStatus
    ? nextStatus === 'active'
    : target.status === 'active';

  if (currentlySuper && (!remainsSuper || !remainsActive)) {
    const activeSuperAdmins = await User.countDocuments({
      roles: 'super_administrator',
      status: 'active'
    });

    if (activeSuperAdmins <= 1) {
      return false;
    }
  }

  return true;
}

router.use(requireAuth);

/**
 * GET /api/v1/admin/overview
 */
router.get(
  '/overview',
  requirePermission('PLATFORM_ANALYTICS'),
  async (req, res) => {
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      disabledUsers,
      totalAuditEvents
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'active' }),
      User.countDocuments({ status: 'suspended' }),
      User.countDocuments({ status: 'disabled' }),
      AuditLog.countDocuments()
    ]);

    res.json({
      success: true,
      data: {
        users: {
          total: totalUsers,
          active: activeUsers,
          suspended: suspendedUsers,
          disabled: disabledUsers
        },
        auditEvents: totalAuditEvents
      }
    });
  }
);

/**
 * GET /api/v1/admin/users
 */
router.get(
  '/users',
  requirePermission('USER_READ'),
  async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 20)
    );

    const filter = {};

    if (req.query.status) {
      if (!['active', 'suspended', 'disabled'].includes(req.query.status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid status filter.'
        });
      }
      filter.status = req.query.status;
    }

    if (req.query.role) {
      if (!VALID_ROLES.includes(req.query.role)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role filter.'
        });
      }
      filter.roles = req.query.role;
    }

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const search = escapeRegex(req.query.q.trim().slice(0, 100));
      filter.$or = [
        { displayName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('displayName email roles status emailVerified lastLoginAt createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: users,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  }
);

/**
 * PATCH /api/v1/admin/users/:id/status
 */
router.patch(
  '/users/:id/status',
  requirePermission('USER_SUSPEND'),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID.'
      });
    }

    const parsed = z.object({
      status: z.enum(['active', 'suspended', 'disabled'])
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'A valid account status is required.'
      });
    }

    if (String(req.authUser._id) === req.params.id &&
        parsed.data.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'You cannot suspend or disable your own account.'
      });
    }

    const target = await User.findById(req.params.id);

    if (!target) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    if (
      target.roles.includes('super_administrator') &&
      !isSuperAdmin(req.authUser)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only a super administrator can modify a super administrator.'
      });
    }

    const safe = await protectLastSuperAdmin(target, parsed.data.status);

    if (!safe) {
      return res.status(409).json({
        success: false,
        message: 'The last active super administrator cannot be deactivated.'
      });
    }

    const previousStatus = target.status;
    target.status = parsed.data.status;
    await target.save();

    await audit(req, {
      action: 'admin.user.status_changed',
      targetType: 'User',
      targetId: target._id,
      outcome: 'success',
      metadata: {
        previousStatus,
        newStatus: target.status
      }
    });

    res.json({
      success: true,
      message: 'User status updated.',
      data: {
        id: target._id,
        displayName: target.displayName,
        email: target.email,
        status: target.status
      }
    });
  }
);

/**
 * PATCH /api/v1/admin/users/:id/roles
 */
router.patch(
  '/users/:id/roles',
  requirePermission('ROLES_MANAGE'),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID.'
      });
    }

    const parsed = z.object({
      roles: z.array(z.enum(VALID_ROLES)).min(1).max(VALID_ROLES.length)
    }).safeParse(req.body);

    if (!parsed.success || new Set(parsed.data?.roles || []).size !== parsed.data?.roles?.length) {
      return res.status(400).json({
        success: false,
        message: 'Provide a non-empty list of valid, unique roles.'
      });
    }

    const target = await User.findById(req.params.id);

    if (!target) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    const actorIsSuper = isSuperAdmin(req.authUser);
    const targetIsSuper = target.roles.includes('super_administrator');
    const requestsPrivilegedRole = parsed.data.roles.some((role) =>
      ['administrator', 'super_administrator'].includes(role)
    );

    if ((targetIsSuper || requestsPrivilegedRole) && !actorIsSuper) {
      return res.status(403).json({
        success: false,
        message: 'Only a super administrator can manage privileged roles.'
      });
    }

    const safe = await protectLastSuperAdmin(target, null, parsed.data.roles);

    if (!safe) {
      return res.status(409).json({
        success: false,
        message: 'The last super administrator cannot lose that role.'
      });
    }

    const previousRoles = [...target.roles];
    target.roles = [...new Set(parsed.data.roles)];
    await target.save();

    await audit(req, {
      action: 'admin.user.roles_changed',
      targetType: 'User',
      targetId: target._id,
      outcome: 'success',
      metadata: {
        previousRoles,
        newRoles: target.roles
      }
    });

    res.json({
      success: true,
      message: 'User roles updated.',
      data: {
        id: target._id,
        displayName: target.displayName,
        email: target.email,
        roles: target.roles
      }
    });
  }
);

/**
 * GET /api/v1/admin/audit
 */
router.get(
  '/audit',
  requirePermission('AUDIT_READ'),
  async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 25)
    );

    const filter = {};

    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      filter.action = req.query.action.trim().slice(0, 120);
    }

    if (['success', 'denied', 'failure'].includes(req.query.outcome)) {
      filter.outcome = req.query.outcome;
    }

    const [events, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: events,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  }
);

export default router;
