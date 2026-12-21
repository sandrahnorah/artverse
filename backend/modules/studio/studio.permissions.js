export const STUDIO_WORKSPACE_ROLES = Object.freeze({
  OWNER: 'owner',
  COLLABORATOR: 'collaborator',
  CLIENT: 'client'
});

const roleAccess = Object.freeze({
  read: [STUDIO_WORKSPACE_ROLES.OWNER, STUDIO_WORKSPACE_ROLES.COLLABORATOR, STUDIO_WORKSPACE_ROLES.CLIENT],
  manage: [STUDIO_WORKSPACE_ROLES.OWNER, STUDIO_WORKSPACE_ROLES.COLLABORATOR],
  invite: [STUDIO_WORKSPACE_ROLES.OWNER],
  manageCollaborators: [STUDIO_WORKSPACE_ROLES.OWNER],
  submit: [STUDIO_WORKSPACE_ROLES.OWNER, STUDIO_WORKSPACE_ROLES.COLLABORATOR],
  review: [STUDIO_WORKSPACE_ROLES.OWNER, STUDIO_WORKSPACE_ROLES.COLLABORATOR, STUDIO_WORKSPACE_ROLES.CLIENT]
});

export function canWorkspaceRole(role, allowedRoles) {
  return allowedRoles.includes(role);
}

export function canAccessWorkspace(role, action) {
  return Boolean(roleAccess[action]?.includes(role));
}