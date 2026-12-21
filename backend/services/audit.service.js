import AuditLog from '../modules/identity/audit.model.js';

const SENSITIVE_KEY =
  /(password|secret|token|cookie|authorization|credential|api.?key|session)/i;

/**
 * Remove sensitive fields before metadata reaches the database.
 */
export function sanitizeAuditMetadata(value, depth = 0) {
  if (depth > 4) return '[MAX_DEPTH]';

  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return value.slice(0, 1000);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .slice(0, 30)
      .map(item => sanitizeAuditMetadata(item, depth + 1));
  }

  if (typeof value === 'object') {
    const safe = {};

    for (const [key, item] of Object.entries(value).slice(0, 50)) {
      if (SENSITIVE_KEY.test(key)) {
        safe[key] = '[REDACTED]';
        continue;
      }

      safe[key] = sanitizeAuditMetadata(item, depth + 1);
    }

    return safe;
  }

  return '[UNSUPPORTED_VALUE]';
}

/**
 * Persist an audit event.
 *
 * Call this from sensitive routes after the action's outcome is known.
 * Audit failures are intentionally propagated to the caller.
 */
export async function recordAudit(req, event) {
  if (!event?.action || !event?.outcome) {
    throw new Error('Audit action and outcome are required.');
  }

  const user = req?.authUser || req?.session?.user || {};

  return AuditLog.create({
    actorId: user.id || user._id?.toString() || null,
    actorEmail: user.email || null,

    action: event.action,
    targetType: event.targetType || null,
    targetId: event.targetId || null,

    outcome: event.outcome,

    ipAddress: req?.ip || null,
    userAgent: req?.get?.('user-agent') || null,

    metadata: sanitizeAuditMetadata(event.metadata || {})
  });
}
