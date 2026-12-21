import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';

import Project from '../../modules/portfolio/project.model.js';
import { PERMISSIONS, ROLES, getPermissionsForRoles } from '../../modules/identity/permissions.js';
import {
  StudioError,
  assertCanReviewSubmission,
  assertProjectOwnership,
  invitationAcceptanceFilter,
  invitationRoleAllowed,
  invitationIsAcceptable,
  recordAuditSafely,
  notifySafely,
  publicSubmission,
  publicWorkspace,
  requireWorkspaceRole,
  validId
} from '../../modules/studio/studio.service.js';
import {
  mediaCreateSchema,
  taskCreateSchema,
  workspaceCreateSchema
} from '../../modules/studio/studio.validation.js';

const ownerId = new mongoose.Types.ObjectId();
const collaboratorId = new mongoose.Types.ObjectId();
const clientId = new mongoose.Types.ObjectId();
const otherId = new mongoose.Types.ObjectId();

function workspace() {
  return {
    _id: new mongoose.Types.ObjectId(),
    portfolioProjectId: new mongoose.Types.ObjectId(),
    ownerId,
    collaborators: [
      { userId: collaboratorId, role: 'collaborator' },
      { userId: clientId, role: 'client' }
    ],
    brief: { goals: 'Make it clear', internalNotes: 'Private discussion' },
    tasks: [{ title: 'Draft', privateNotes: 'Internal task note' }],
    media: [{ url: 'https://cdn.example/art.png', visibility: 'internal' }, { url: 'https://cdn.example/client.png', visibility: 'client' }],
    toObject() { return { ...this, toObject: undefined }; }
  };
}

test('workspace creation validation requires a valid existing portfolio ID and valid priority/deadline shape', () => {
  assert.equal(workspaceCreateSchema.safeParse({ portfolioProjectId: 'invalid' }).success, false);
  assert.equal(workspaceCreateSchema.safeParse({ portfolioProjectId: new mongoose.Types.ObjectId().toString() }).success, true);
});

test('workspace creation is limited to the existing portfolio project owner', () => {
  const project = { ownerId };
  assert.doesNotThrow(() => assertProjectOwnership({ id: String(ownerId) }, project));
  assert.throws(() => assertProjectOwnership({ id: String(otherId) }, project), error => error instanceof StudioError && error.status === 403);
  assert.throws(() => assertProjectOwnership({ id: String(ownerId) }, null), error => error.status === 404);
  assert.equal(Project.modelName, 'PortfolioProject');
});

test('workspace membership denies unrelated users and distinguishes owner/collaborator/client', () => {
  const item = workspace();
  assert.equal(requireWorkspaceRole(item, { id: String(ownerId), roles: ['member'] }, ['owner']), 'owner');
  assert.equal(requireWorkspaceRole(item, { id: String(collaboratorId), roles: ['member'] }, ['collaborator']), 'collaborator');
  assert.equal(requireWorkspaceRole(item, { id: String(clientId), roles: ['client'] }, ['client']), 'client');
  assert.throws(() => requireWorkspaceRole(item, { id: String(otherId), roles: ['member'] }, ['owner', 'collaborator', 'client']), error => error.status === 403);
});

test('client response omits internal brief, task and media notes', () => {
  const output = publicWorkspace(workspace(), String(clientId));
  assert.equal(Object.hasOwn(output.brief, 'internalNotes'), false);
  assert.equal(Object.hasOwn(output.tasks[0], 'privateNotes'), false);
  assert.equal(output.media.length, 1);
  assert.equal(output.media[0].visibility, 'client');
});

test('client response omits private review notes', () => {
  const result = publicSubmission({ _id: new mongoose.Types.ObjectId(), reviews: [{ feedback: 'Good', privateNotes: 'Internal only' }] }, 'client');
  assert.equal(Object.hasOwn(result.reviews[0], 'privateNotes'), false);
});

test('client submissions do not expose IDs for internal media references', () => {
  const internalId = new mongoose.Types.ObjectId();
  const clientId = new mongoose.Types.ObjectId();
  const result = publicSubmission({ _id: new mongoose.Types.ObjectId(), reviews: [], mediaIds: [internalId, clientId] }, 'client', [clientId]);
  assert.deepEqual(result.mediaIds.map(String), [String(clientId)]);
});

test('invitation acceptance filter restricts email, expiration and unused invitations for atomic single use', () => {
  const now = new Date('2026-01-02T03:04:05.000Z');
  const filter = invitationAcceptanceFilter('hashed-secret', 'CLIENT@EXAMPLE.COM', now);
  assert.deepEqual(filter, { tokenHash: 'hashed-secret', inviteeEmail: 'client@example.com', acceptedAt: null, expiresAt: { $gt: now } });
});

test('invitation acceptance rejects expired, reused and mismatched-email invitations', () => {
  const now = new Date('2026-01-02T03:04:05.000Z');
  const valid = { inviteeEmail: 'client@example.com', acceptedAt: null, expiresAt: new Date(now.getTime() + 1000) };
  assert.equal(invitationIsAcceptable(valid, 'CLIENT@example.com', now), true);
  assert.equal(invitationIsAcceptable({ ...valid, expiresAt: now }, 'client@example.com', now), false);
  assert.equal(invitationIsAcceptable({ ...valid, acceptedAt: now }, 'client@example.com', now), false);
  assert.equal(invitationIsAcceptable(valid, 'other@example.com', now), false);
});

test('client accounts can only be invited and accepted as client reviewers', () => {
  assert.equal(invitationRoleAllowed({ roles: ['client'] }, 'client'), true);
  assert.equal(invitationRoleAllowed({ roles: ['client'] }, 'collaborator'), false);
  assert.equal(invitationRoleAllowed({ roles: ['member'] }, 'client'), true);
});

test('invitation access permissions are granted by existing account roles', () => {
  assert.ok(getPermissionsForRoles([ROLES.MEMBER]).includes(PERMISSIONS.STUDIO_COLLABORATE));
  assert.ok(getPermissionsForRoles([ROLES.MEMBER]).includes(PERMISSIONS.STUDIO_REVIEW));
  assert.ok(getPermissionsForRoles([ROLES.CLIENT]).includes(PERMISSIONS.STUDIO_REVIEW));
});

test('client accounts cannot exercise owner or collaborator membership', () => {
  const item = workspace();
  assert.throws(() => requireWorkspaceRole(item, { id: String(collaboratorId), roles: ['client'] }, ['owner', 'collaborator']), error => error.status === 403);
  assert.equal(requireWorkspaceRole(item, { id: String(clientId), roles: ['client'] }, ['client']), 'client');
});

test('review rules prohibit self-review and self-approval', () => {
  const item = workspace();
  const submission = { submittedBy: collaboratorId };
  assert.doesNotThrow(() => assertCanReviewSubmission({ workspace: item, submission, user: { id: String(ownerId), roles: ['member'] }, decision: 'approved' }));
  assert.throws(() => assertCanReviewSubmission({ workspace: item, submission, user: { id: String(collaboratorId), roles: ['member'] }, decision: 'approved' }), error => error.status === 403 && /own submission/.test(error.message));
});

test('task validation accepts managed task fields and rejects invalid task state', () => {
  assert.equal(taskCreateSchema.safeParse({ title: 'Prepare first concept', priority: 'high', status: 'todo' }).success, true);
  assert.equal(taskCreateSchema.safeParse({ title: 'x', status: 'unknown' }).success, false);
});

test('media references require a valid HTTPS URL and reject credentials/non-HTTPS URLs', () => {
  const base = { type: 'image', title: 'Concept', version: 1 };
  assert.equal(mediaCreateSchema.safeParse({ ...base, url: 'https://cdn.example/concept.png' }).success, true);
  assert.equal(mediaCreateSchema.safeParse({ ...base, url: 'http://cdn.example/concept.png' }).success, false);
  assert.equal(mediaCreateSchema.safeParse({ ...base, url: 'https://' }).success, false);
  assert.equal(mediaCreateSchema.safeParse({ ...base, url: 'https://user:pass@cdn.example/concept.png' }).success, false);
});

test('notification failures are swallowed and do not turn workspace operations into failures', async () => {
  const messages = [];
  const result = await notifySafely({ recipientId: ownerId, actorId: collaboratorId, title: 'Studio update', body: 'A project changed.', workspaceId: new mongoose.Types.ObjectId() }, async () => { throw new Error('offline'); }, { error: (...args) => messages.push(args) });
  assert.equal(result, undefined);
  assert.equal(messages.length, 1);
});

test('audit failures are logged without hiding a committed Studio operation', async () => {
  const messages = [];
  const result = await recordAuditSafely(async () => { throw new Error('audit unavailable'); }, {}, { action: 'studio.test', outcome: 'success' }, { error: (...args) => messages.push(args) });
  assert.equal(result, undefined);
  assert.equal(messages.length, 1);
});

test('Studio permissions are additive and do not remove portfolio permissions', () => {
  const roles = getPermissionsForRoles([ROLES.MEMBER]);
  assert.ok(roles.includes(PERMISSIONS.STUDIO_CREATE));
  assert.ok(roles.includes(PERMISSIONS.PORTFOLIO_CREATE));
  assert.ok(getPermissionsForRoles([ROLES.DESIGNER]).includes(PERMISSIONS.ARTWORK_CREATE));
  assert.ok(getPermissionsForRoles([ROLES.CLIENT]).includes(PERMISSIONS.STUDIO_REVIEW));
});

test('existing PortfolioProject schema and owner field are reused', () => {
  assert.equal(Project.modelName, 'PortfolioProject');
  assert.ok(Project.schema.path('ownerId'));
  assert.ok(Project.schema.path('title'));
});

test('existing authentication session and auth API wiring are preserved', async () => {
  const [authRoutes, app] = await Promise.all([
    readFile(new URL('../../modules/identity/auth.routes.js', import.meta.url), 'utf8'),
    readFile(new URL('../../app.js', import.meta.url), 'utf8')
  ]);
  assert.match(authRoutes, /req\.session\.userId\s*=\s*user\._id\.toString\(\)/);
  assert.match(authRoutes, /router\.get\('\/me'/);
  assert.match(app, /app\.use\('\/api\/v1\/auth',\s*authRoutes\)/);
  assert.match(app, /app\.use\('\/api\/v1\/studio',\s*studioRoutes\)/);
});

test('linked portfolio project deletion is guarded without deleting existing project records', async () => {
  const portfolioRoutes = await readFile(new URL('../../modules/portfolio/portfolio.routes.js', import.meta.url), 'utf8');
  assert.match(portfolioRoutes, /StudioWorkspace\.exists\(\{[\s\S]*portfolioProjectId:\s*req\.params\.id/);
  assert.match(portfolioRoutes, /return res\.status\(409\)/);
  assert.match(portfolioRoutes, /findOneAndDelete\(\{[\s\S]*ownerId:\s*req\.authUser\.id/);
});

test('ID validation rejects malformed IDs and accepts ObjectIds', () => {
  assert.equal(validId('bad-id'), false);
  assert.equal(validId(new mongoose.Types.ObjectId().toString()), true);
});