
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
