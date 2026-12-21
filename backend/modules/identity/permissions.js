/**
 * ARTVERSE GLOBAL
 * Central permission registry.
 */

export const ROLES = Object.freeze({
  MEMBER: 'member',
  ARTIST: 'artist',
  DESIGNER: 'designer',
  STUDENT: 'student',
  INSTRUCTOR: 'instructor',
  CLIENT: 'client',
  SELLER: 'seller',
  AGENCY: 'agency',
  CURATOR: 'curator',
  MODERATOR: 'moderator',
  ADMINISTRATOR: 'administrator',
  SUPER_ADMINISTRATOR: 'super_administrator'
});

export const PERMISSIONS = Object.freeze({
  PROFILE_READ: 'profile.read',
  PROFILE_UPDATE: 'profile.update',

  PORTFOLIO_CREATE: 'portfolio.create',
  PORTFOLIO_UPDATE_OWN: 'portfolio.update.own',
  PORTFOLIO_DELETE_OWN: 'portfolio.delete.own',
  PORTFOLIO_PUBLISH: 'portfolio.publish',

  STUDIO_CREATE: 'studio.create',
  STUDIO_MANAGE_OWN: 'studio.manage.own',
  STUDIO_COLLABORATE: 'studio.collaborate',
  STUDIO_REVIEW: 'studio.review',

  ARTWORK_CREATE: 'artworks.create',
  ARTWORK_UPDATE_OWN: 'artworks.update.own',
  ARTWORK_DELETE_OWN: 'artworks.delete.own',
  ARTWORK_PUBLISH: 'artworks.publish',
  ARTWORK_MODERATE: 'artworks.moderate',

  COURSE_CREATE: 'courses.create',
  COURSE_MANAGE_OWN: 'courses.manage.own',
  COURSE_ENROLL: 'courses.enroll',
  COURSE_MANAGE_ALL: 'courses.manage.all',

  PRODUCT_CREATE: 'products.create',
  PRODUCT_MANAGE_OWN: 'products.manage.own',
  PRODUCT_MANAGE_ALL: 'products.manage.all',

  ORDER_READ_OWN: 'orders.read.own',
  ORDER_MANAGE: 'orders.manage',

  USER_READ: 'users.read',
  USER_MANAGE: 'users.manage',
  USER_SUSPEND: 'users.suspend',

  CONTENT_MODERATE: 'content.moderate',
  REPORT_REVIEW: 'reports.review',

  PAYMENT_READ_OWN: 'payments.read.own',
  PAYMENT_MANAGE: 'payments.manage',
  PAYMENT_REFUND: 'payments.refund',

  PLATFORM_ANALYTICS: 'platform.analytics',
  PLATFORM_CONFIGURE: 'platform.configure',
  ROLES_MANAGE: 'roles.manage',
  AUDIT_READ: 'audit.read',
  SUPER_ADMIN_MANAGE: 'super_admin.manage'
});

const rolePermissions = {
  [ROLES.MEMBER]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.PORTFOLIO_CREATE,
    PERMISSIONS.PORTFOLIO_UPDATE_OWN,
    PERMISSIONS.PORTFOLIO_DELETE_OWN,
    PERMISSIONS.PORTFOLIO_PUBLISH,
    PERMISSIONS.STUDIO_CREATE,
    PERMISSIONS.STUDIO_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.ARTIST]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.ARTWORK_CREATE,
    PERMISSIONS.ARTWORK_UPDATE_OWN,
    PERMISSIONS.ARTWORK_DELETE_OWN,
    PERMISSIONS.STUDIO_CREATE,
    PERMISSIONS.STUDIO_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.DESIGNER]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.ARTWORK_CREATE,
    PERMISSIONS.ARTWORK_UPDATE_OWN,
    PERMISSIONS.ARTWORK_DELETE_OWN,
    PERMISSIONS.STUDIO_CREATE,
    PERMISSIONS.STUDIO_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.STUDENT]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.COURSE_ENROLL,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.INSTRUCTOR]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.COURSE_CREATE,
    PERMISSIONS.COURSE_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.CLIENT]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.ORDER_READ_OWN,
    PERMISSIONS.STUDIO_REVIEW,
    PERMISSIONS.PAYMENT_READ_OWN
  ],

  [ROLES.SELLER]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.PRODUCT_CREATE,
    PERMISSIONS.PRODUCT_MANAGE_OWN,
    PERMISSIONS.ORDER_READ_OWN,
    PERMISSIONS.STUDIO_CREATE,
    PERMISSIONS.STUDIO_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.AGENCY]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.PROFILE_UPDATE,
    PERMISSIONS.ARTWORK_CREATE,
    PERMISSIONS.ARTWORK_UPDATE_OWN,
    PERMISSIONS.STUDIO_CREATE,
    PERMISSIONS.STUDIO_MANAGE_OWN,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.CURATOR]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.ARTWORK_MODERATE,
    PERMISSIONS.ARTWORK_PUBLISH,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.MODERATOR]: [
    PERMISSIONS.PROFILE_READ,
    PERMISSIONS.CONTENT_MODERATE,
    PERMISSIONS.REPORT_REVIEW,
    PERMISSIONS.STUDIO_COLLABORATE,
    PERMISSIONS.STUDIO_REVIEW
  ],

  [ROLES.ADMINISTRATOR]: [
    ...Object.values(PERMISSIONS).filter(
      permission => permission !== PERMISSIONS.SUPER_ADMIN_MANAGE
    )
  ],

  [ROLES.SUPER_ADMINISTRATOR]: ['*']
};

export function getPermissionsForRoles(roles = []) {
  const permissions = new Set();

  for (const role of roles) {
    for (const permission of rolePermissions[role] || []) {
      permissions.add(permission);
    }
  }

  return [...permissions];
}

export function hasPermission(roles = [], permission) {
  if (!permission) return false;

  if (roles.includes(ROLES.SUPER_ADMINISTRATOR)) {
    return true;
  }

  return roles.some(role =>
    (rolePermissions[role] || []).includes(permission)
  );
}

export function hasAnyRole(userRoles = [], allowedRoles = []) {
  return allowedRoles.some(role => userRoles.includes(role));
}
