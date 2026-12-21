import crypto from 'node:crypto';
import mongoose from 'mongoose';

import Project from '../portfolio/project.model.js';
import User from '../identity/user.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { PERMISSIONS, hasPermission } from '../identity/permissions.js';
import { canWorkspaceRole } from './studio.permissions.js';
import {
  StudioActivity,
  StudioInvitation,
  StudioSubmission,
  StudioWorkspace
} from './studio.model.js';

export class StudioError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validId(value) {
  return mongoose.isValidObjectId(value);
}

export function roleFor(workspace, userId) {
  const id = String(userId);
  if (String(workspace.ownerId) === id) return 'owner';
  return workspace.collaborators.find(item => String(item.userId) === id)?.role || null;
}

export function requireWorkspaceRole(workspace, user, allowed) {
  const role = roleFor(workspace, user.id);
  if ((user.roles || []).includes('client') && role !== 'client') {
    throw new StudioError(403, 'Client accounts cannot use internal workspace access.');
  }
  if (!role || !canWorkspaceRole(role, allowed)) throw new StudioError(403, 'You cannot access this workspace.');
  const permission = {
    owner: PERMISSIONS.STUDIO_MANAGE_OWN,
    collaborator: PERMISSIONS.STUDIO_COLLABORATE,
    client: PERMISSIONS.STUDIO_REVIEW
  }[role];
  if (!hasPermission(user.roles || [], permission)) {
    throw new StudioError(403, 'Your account does not have the required Studio permission.');
  }
  return role;
}

export function assertProjectOwnership(user, project) {
  if (!project) throw new StudioError(404, 'Portfolio project not found.');
  if (String(project.ownerId) !== user.id) {
    throw new StudioError(403, 'Only the portfolio project owner can create its workspace.');
  }
}

export function invitationAcceptanceFilter(tokenHash, email, now = new Date()) {
  return {
    tokenHash,
    inviteeEmail: email.toLowerCase(),
    acceptedAt: null,
    expiresAt: { $gt: now }
  };
}

export function invitationIsAcceptable(invitation, email, now = new Date()) {
  return Boolean(invitation) &&
    String(invitation.inviteeEmail).toLowerCase() === email.toLowerCase() &&
    !invitation.acceptedAt &&
    new Date(invitation.expiresAt).getTime() > now.getTime();
}

export function invitationRoleAllowed(user, role) {
  const roles = user.roles || [];
  return !roles.includes('client') || role === 'client';
}

export function assertCanReviewSubmission({ workspace, submission, user, decision }) {
  requireWorkspaceRole(workspace, user, ['owner', 'collaborator', 'client']);
  if (String(submission.submittedBy) === user.id) {
    throw new StudioError(403, decision === 'approved'
      ? 'You cannot approve your own submission.'
      : 'Submitters cannot review their own submission.');
  }
}

export function publicWorkspace(workspace, userId) {
  const result = workspace.toObject ? workspace.toObject() : { ...workspace };
  const role = roleFor(result, userId);
  if (role === 'client') {
    if (result.brief) delete result.brief.internalNotes;
    result.tasks = (result.tasks || []).map(task => {
      const copy = { ...task };
      delete copy.privateNotes;
      return copy;
    });
    result.media = (result.media || []).filter(item => item.visibility !== 'internal');
  }
  result.id = String(result._id);
  result.membership = role;
  return result;
}

export function publicSubmission(submission, role, visibleMediaIds = null) {
  const result = submission.toObject ? submission.toObject() : { ...submission };
  if (role === 'client') {
    result.reviews = (result.reviews || []).map(review => {
      const copy = { ...review };
      delete copy.privateNotes;
      return copy;
    });
    if (visibleMediaIds) {
      const visible = new Set(visibleMediaIds.map(String));
      result.mediaIds = (result.mediaIds || []).filter(id => visible.has(String(id)));
    }
  }
  result.id = String(result._id);
  return result;
}

export async function addActivity(
  workspaceId,
  actorId,
  action,
  summary,
  visibility = 'client',
  logger = console
) {
  try {
    return await StudioActivity.create({ workspaceId, actorId, action, summary, visibility });
  } catch (error) {
    logger.error('[ARTVERSE STUDIO ACTIVITY FAILURE]', error.message);
    return null;
  }
}

export async function notifySafely(
  { recipientId, actorId, title, body, workspaceId },
  create = createNotification,
  logger = console
) {
  try {
    return await create({
      recipientId,
      actorId,
      type: 'project',
      title,
      body,
      actionUrl: '/customer/studio.html',
      data: { workspaceId: String(workspaceId) }
    });
  } catch (error) {
    logger.error('[ARTVERSE STUDIO NOTIFICATION FAILURE]', error.message);
  }
}

export async function createWorkspace({ user, input }) {
  const project = await Project.findById(input.portfolioProjectId);
  assertProjectOwnership(user, project);
  if (!hasPermission(user.roles || [], PERMISSIONS.STUDIO_CREATE)) throw new StudioError(403, 'Studio creation is not allowed for this account.');

  const exists = await StudioWorkspace.exists({ portfolioProjectId: project._id });
  if (exists) throw new StudioError(409, 'A Studio workspace already exists for this portfolio project.');

  try {
    const workspace = await StudioWorkspace.create({
      portfolioProjectId: project._id,
      ownerId: user.id,
      title: input.title || project.title,
      priority: input.priority,
      deadline: input.deadline ? new Date(input.deadline) : null
    });
    await addActivity(workspace._id, user.id, 'workspace.created', 'Studio workspace created.');
    return workspace;
  } catch (error) {
    if (error.code === 11000) throw new StudioError(409, 'A Studio workspace already exists for this portfolio project.');
    throw error;
  }
}

export async function createInvitation({ workspace, user, input }) {
  const token = crypto.randomBytes(32).toString('hex');
  const invitation = await StudioInvitation.create({
    workspaceId: workspace._id,
    inviteeEmail: input.email.toLowerCase(),
    role: input.role,
    tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
    invitedBy: user.id,
    expiresAt: new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000)
  });
  await addActivity(workspace._id, user.id, 'invitation.created', `Invitation sent to ${input.email.toLowerCase()}.`, 'internal');
  const invitee = await User.findOne({ email: input.email.toLowerCase(), status: 'active' }).select('_id');
  if (invitee) {
    await notifySafely({ recipientId: invitee._id, actorId: user.id, title: 'Studio invitation', body: `You were invited to ${workspace.title}.`, workspaceId: workspace._id });
  }
  return { invitation, token };
}

export async function acceptInvitation({ token, user }) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const candidate = await StudioInvitation.findOne(
    invitationAcceptanceFilter(tokenHash, user.email, now)
  ).select('role');
  if (!candidate || !invitationRoleAllowed(user, candidate.role)) {
    throw new StudioError(400, 'Invitation is invalid, expired, already used, or addressed to another account.');
  }
  const invitationPermission = candidate.role === 'client'
    ? PERMISSIONS.STUDIO_REVIEW
    : PERMISSIONS.STUDIO_COLLABORATE;
  if (!hasPermission(user.roles || [], invitationPermission)) {
    throw new StudioError(403, 'Your account does not have permission to accept this Studio invitation.');
  }
  const invitation = await StudioInvitation.findOneAndUpdate(
    { ...invitationAcceptanceFilter(tokenHash, user.email, now), role: candidate.role },
    { $set: { acceptedAt: now, acceptedBy: user.id } },
    { new: true }
  ).select('+tokenHash');
  if (!invitation) throw new StudioError(400, 'Invitation is invalid, expired, already used, or addressed to another account.');

  const workspace = await StudioWorkspace.findById(invitation.workspaceId);
  if (!workspace) throw new StudioError(404, 'Workspace not found.');
  if (String(workspace.ownerId) !== user.id && !workspace.collaborators.some(item => String(item.userId) === user.id)) {
    workspace.collaborators.push({ userId: user.id, role: invitation.role, addedBy: invitation.invitedBy });
    await workspace.save();
  }
  await addActivity(workspace._id, user.id, 'invitation.accepted', `${user.displayName} joined the workspace.`, 'client');
  await notifySafely({ recipientId: workspace.ownerId, actorId: user.id, title: 'Invitation accepted', body: `${user.displayName} joined ${workspace.title}.`, workspaceId: workspace._id });
  return workspace;
}

export async function recordAuditSafely(recordAudit, req, event, logger = console) {
  try {
    await recordAudit(req, event);
  } catch (error) {
    logger.error('[ARTVERSE STUDIO AUDIT FAILURE]', error.message);
  }
}
