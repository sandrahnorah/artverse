import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROLES,
  PERMISSIONS,
  hasPermission,
  hasAnyRole,
  getPermissionsForRoles
} from '../../modules/identity/permissions.js';

test('artists can create artwork', () => {
  assert.equal(
    hasPermission([ROLES.ARTIST], PERMISSIONS.ARTWORK_CREATE),
    true
  );
});

test('artists cannot manage platform users', () => {
  assert.equal(
    hasPermission([ROLES.ARTIST], PERMISSIONS.USER_MANAGE),
    false
  );
});

test('students can enroll in courses', () => {
  assert.equal(
    hasPermission([ROLES.STUDENT], PERMISSIONS.COURSE_ENROLL),
    true
  );
});

test('sellers can manage their own products', () => {
  assert.equal(
    hasPermission([ROLES.SELLER], PERMISSIONS.PRODUCT_MANAGE_OWN),
    true
  );
});

test('administrators cannot manage super-administrators', () => {
  assert.equal(
    hasPermission(
      [ROLES.ADMINISTRATOR],
      PERMISSIONS.SUPER_ADMIN_MANAGE
    ),
    false
  );
});

test('super-administrators have all permissions', () => {
  assert.equal(
    hasPermission(
      [ROLES.SUPER_ADMINISTRATOR],
      PERMISSIONS.SUPER_ADMIN_MANAGE
    ),
    true
  );
});

test('multiple roles combine permissions', () => {
  const permissions = getPermissionsForRoles([
    ROLES.ARTIST,
    ROLES.STUDENT
  ]);

  assert.ok(permissions.includes(PERMISSIONS.ARTWORK_CREATE));
  assert.ok(permissions.includes(PERMISSIONS.COURSE_ENROLL));
});

test('unknown roles receive no permissions', () => {
  assert.deepEqual(
    getPermissionsForRoles(['unknown_role']),
    []
  );
});

test('role matching requires an assigned role', () => {
  assert.equal(
    hasAnyRole([ROLES.ARTIST], [ROLES.ARTIST, ROLES.ADMINISTRATOR]),
    true
  );

  assert.equal(
    hasAnyRole([ROLES.ARTIST], [ROLES.ADMINISTRATOR]),
    false
  );
});
