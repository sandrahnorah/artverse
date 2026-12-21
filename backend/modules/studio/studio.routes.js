import { Router } from 'express';
import mongoose from 'mongoose';

import { requireAuth, requirePermission } from '../../middleware/authorization.js';
import { recordAudit } from '../../services/audit.service.js';
import User from '../identity/user.model.js';
import { PERMISSIONS, hasPermission } from '../identity/permissions.js';
import {
  StudioActivity,
  StudioInvitation,
  StudioSubmission,
  StudioWorkspace
} from './studio.model.js';
import {
  acceptInvitationSchema,
  briefSchema,
  invitationSchema,
  mediaCreateSchema,
  pageSchema,
  reviewSchema,
  submissionSchema,
  taskCreateSchema,
  taskUpdateSchema,
  workspaceCreateSchema,
  workspaceUpdateSchema
} from './studio.validation.js';
import {
  StudioError,
  acceptInvitation,
  addActivity,
  assertCanReviewSubmission,
  createInvitation,
  createWorkspace,
  invitationRoleAllowed,
  notifySafely,
  publicSubmission,
  publicWorkspace,
  recordAuditSafely,
  requireWorkspaceRole,
  validId
} from './studio.service.js';

const router = Router();
router.use(requireAuth);

function invalidId(res, label = 'ID') {
  return res.status(400).json({ success: false, error: `Invalid ${label}.` });
}

function invalidBody(res, parsed, message) {
  return res.status(400).json({
    success: false,
    error: message,
    details: parsed.error.flatten().fieldErrors
  });
}

async function loadWorkspace(id) {
  if (!validId(id)) throw new StudioError(400, 'Invalid workspace ID.');
  const workspace = await StudioWorkspace.findById(id);
  if (!workspace) throw new StudioError(404, 'Workspace not found.');
  return workspace;
}

function replyStudioError(error, res) {
  if (error instanceof StudioError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({ success: false, error: 'Studio data failed validation.' });
  }
  if (error.code === 11000) {
    return res.status(409).json({ success: false, error: 'This Studio record already exists.' });
  }
  console.error('[ARTVERSE STUDIO ERROR]', error.message);
  return res.status(500).json({ success: false, error: 'Studio request failed.' });
}

function pageOf(query) {
  const parsed = pageSchema.safeParse(query);
  if (!parsed.success) throw new StudioError(400, 'Invalid pagination values.');
  return parsed.data;
}

async function audit(req, action, targetType, targetId, metadata = {}) {
  await recordAuditSafely(recordAudit, req, {
    action,
    outcome: 'success',
    targetType,
    targetId: String(targetId),
    metadata
  });
}

function accessibleWorkspaceFilter(user) {
  if ((user.roles || []).includes('client')) {
    return hasPermission(user.roles || [], PERMISSIONS.STUDIO_REVIEW)
      ? { 'collaborators.userId': user.id, 'collaborators.role': 'client' }
      : { _id: null };
  }
  const clauses = [];
  if (hasPermission(user.roles || [], PERMISSIONS.STUDIO_MANAGE_OWN)) {
    clauses.push({ ownerId: user.id });
  }
  if (hasPermission(user.roles || [], PERMISSIONS.STUDIO_COLLABORATE)) {
    clauses.push({ 'collaborators.userId': user.id, 'collaborators.role': 'collaborator' });
  }
  if (hasPermission(user.roles || [], PERMISSIONS.STUDIO_REVIEW)) {
    clauses.push({ 'collaborators.userId': user.id, 'collaborators.role': 'client' });
  }
  return clauses.length ? { $or: clauses } : { _id: null };
}

router.get('/overview', requirePermission(PERMISSIONS.PROFILE_READ), async (req, res) => {
  const membership = accessibleWorkspaceFilter(req.authUser);
  const [workspaces, workspaceIds, totalWorkspaces] = await Promise.all([
    StudioWorkspace.find(membership).sort({ updatedAt: -1 }).limit(8),
    StudioWorkspace.find(membership).distinct('_id'),
    StudioWorkspace.countDocuments(membership)
  ]);
  const [tasks, pendingReviews] = await Promise.all([
    StudioWorkspace.aggregate([
      { $match: { _id: { $in: workspaceIds } } },
      { $unwind: '$tasks' },
      { $match: { 'tasks.status': { $ne: 'done' } } },
      { $count: 'count' }
    ]),
    StudioSubmission.countDocuments({ submittedBy: { $ne: req.authUser.id }, status: 'submitted', workspaceId: { $in: workspaceIds } })
  ]);
  return res.json({
    success: true,
    overview: {
      workspaceCount: totalWorkspaces,
      openTaskCount: tasks[0]?.count || 0,
      pendingReviewCount: pendingReviews,
      workspaces: workspaces.map(item => publicWorkspace(item, req.authUser.id))
    }
  });
});

router.get('/workspaces', requirePermission(PERMISSIONS.PROFILE_READ), async (req, res) => {
  const { page, limit } = pageOf(req.query);
  const membership = accessibleWorkspaceFilter(req.authUser);
  const filter = { ...membership, archivedAt: null };
  const [items, total] = await Promise.all([
    StudioWorkspace.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
    StudioWorkspace.countDocuments(filter)
  ]);
  return res.json({ success: true, workspaces: items.map(item => publicWorkspace(item, req.authUser.id)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.get('/invitations', async (req, res) => {
  const { page, limit } = pageOf(req.query);
  const roleConditions = [];
  const clientAccount = (req.authUser.roles || []).includes('client');
  if (!clientAccount && hasPermission(req.authUser.roles || [], PERMISSIONS.STUDIO_COLLABORATE)) {
    roleConditions.push({ role: 'collaborator' });
  }
  if (hasPermission(req.authUser.roles || [], PERMISSIONS.STUDIO_REVIEW)) {
    roleConditions.push({ role: 'client' });
  }
  const filter = {
    inviteeEmail: req.authUser.email.toLowerCase(),
    acceptedAt: null,
    expiresAt: { $gt: new Date() },
    role: { $in: roleConditions.length ? roleConditions.map(item => item.role) : [] }
  };
  const [items, total] = await Promise.all([
    StudioInvitation.find(filter).select('-tokenHash').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('workspaceId', 'title'),
    StudioInvitation.countDocuments(filter)
  ]);
  return res.json({
    success: true,
    invitations: items.map(item => ({
      id: String(item._id), role: item.role, expiresAt: item.expiresAt,
      workspace: item.workspaceId ? { id: String(item.workspaceId._id), title: item.workspaceId.title } : null
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  });
});

async function createSubmissionReview(req, res, next) {
  try {
    const workspace = await loadWorkspace(req.params.workspaceId);
    const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
    if (!validId(req.params.submissionId)) return invalidId(res, 'submission ID');

    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) return invalidBody(res, parsed, 'Invalid review.');
    if (role === 'client' && parsed.data.privateNotes) {
      return res.status(403).json({ success: false, error: 'Clients cannot submit internal review notes.' });
    }
    if (role === 'client' && parsed.data.decision === 'changes_requested' && !parsed.data.feedback.trim()) {
      return res.status(400).json({ success: false, error: 'Feedback is required when requesting changes.' });
    }

    const submission = await StudioSubmission.findOne({
      _id: req.params.submissionId,
      workspaceId: workspace._id
    });
    if (!submission) return res.status(404).json({ success: false, error: 'Submission not found.' });

    assertCanReviewSubmission({
      workspace,
      submission,
      user: req.authUser,
      decision: parsed.data.decision
    });

    submission.reviews.push({ ...parsed.data, reviewerId: req.authUser.id });
    submission.status = parsed.data.decision;
    await submission.save();
    workspace.stage = parsed.data.decision === 'approved' ? 'complete' : 'revision';
    await workspace.save();

    await addActivity(
      workspace._id,
      req.authUser.id,
      'submission.reviewed',
      parsed.data.decision === 'approved' ? 'A submission was approved.' : 'Changes were requested.',
      'client'
    );
    await audit(req, 'studio.submission.reviewed', 'studio_submission', submission._id, {
      decision: parsed.data.decision,
      workspaceId: workspace._id
    });
    await notifySafely({
      recipientId: submission.submittedBy,
      actorId: req.authUser.id,
      title: parsed.data.decision === 'approved' ? 'Submission approved' : 'Changes requested',
      body: `A review was added to ${workspace.title}.`,
      workspaceId: workspace._id
    });

    const visibleMediaIds = workspace.media
      .filter(media => role !== 'client' || media.visibility === 'client')
      .map(media => media._id);
    return res.status(201).json({
      success: true,
      submission: publicSubmission(submission, role, visibleMediaIds)
    });
  } catch (error) {
    return next(error);
  }
}

router.post('/workspaces/:workspaceId/submissions/:submissionId/reviews', createSubmissionReview);

router.post('/workspaces', requirePermission(PERMISSIONS.STUDIO_CREATE), async (req, res) => {
  const parsed = workspaceCreateSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid workspace information.');
  const workspace = await createWorkspace({ user: req.authUser, input: parsed.data });
  await audit(req, 'studio.workspace.created', 'studio_workspace', workspace._id, { portfolioProjectId: workspace.portfolioProjectId });
  return res.status(201).json({ success: true, workspace: publicWorkspace(workspace, req.authUser.id) });
});

router.get('/workspaces/:workspaceId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  return res.json({ success: true, workspace: publicWorkspace(workspace, req.authUser.id) });
});

router.delete('/workspaces/:workspaceId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  if (requireWorkspaceRole(workspace, req.authUser, ['owner']) !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the workspace owner can archive it.' });
  }
  await StudioWorkspace.updateOne({ _id: workspace._id, ownerId: req.authUser.id }, {
    $set: { archivedAt: new Date() }
  });
  await addActivity(workspace._id, req.authUser.id, 'workspace.archived', 'Workspace archived.');
  await audit(req, 'studio.workspace.archived', 'studio_workspace', workspace._id);
  return res.json({ success: true, message: 'Workspace archived; linked portfolio data remains intact.' });
});

router.patch('/workspaces/:workspaceId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  const parsed = workspaceUpdateSchema.safeParse(req.body);
  if (!parsed.success || !Object.keys(parsed.data || {}).length) return parsed.success ? res.status(400).json({ success: false, error: 'Empty workspace update.' }) : invalidBody(res, parsed, 'Invalid workspace update.');
  Object.assign(workspace, parsed.data);
  if (parsed.data.deadline !== undefined) workspace.deadline = parsed.data.deadline ? new Date(parsed.data.deadline) : null;
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'workspace.updated', 'Workspace details updated.');
  await audit(req, 'studio.workspace.updated', 'studio_workspace', workspace._id);
  return res.json({ success: true, workspace: publicWorkspace(workspace, req.authUser.id) });
});

router.patch('/workspaces/:workspaceId/brief', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  const parsed = briefSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid creative brief.');
  Object.assign(workspace.brief, parsed.data);
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'brief.updated', 'Creative brief updated.', 'internal');
  await audit(req, 'studio.brief.updated', 'studio_workspace', workspace._id);
  return res.json({ success: true, brief: publicWorkspace(workspace, req.authUser.id).brief });
});

router.get('/workspaces/:workspaceId/collaborators', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  const { page, limit } = pageOf(req.query);
  const total = workspace.collaborators.length;
  const pageItems = workspace.collaborators.slice((page - 1) * limit, page * limit);
  const ids = pageItems.map(item => item.userId);
  const users = await User.find({ _id: { $in: ids } }).select('displayName email roles profile.avatarUrl').lean();
  const byId = new Map(users.map(user => [String(user._id), user]));
  const collaborators = pageItems.map(item => ({
    user: byId.get(String(item.userId)) ? {
      id: String(item.userId), displayName: byId.get(String(item.userId)).displayName,
      ...(!((req.authUser.roles || []).includes('client')) ? { email: byId.get(String(item.userId)).email } : {}),
      avatarUrl: byId.get(String(item.userId)).profile?.avatarUrl || ''
    } : { id: String(item.userId), displayName: 'Unavailable account' },
    role: item.role,
    joinedAt: item.joinedAt
  }));
  return res.json({ success: true, ownerId: String(workspace.ownerId), collaborators, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.get('/workspaces/:workspaceId/tasks/:taskId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  if (!validId(req.params.taskId)) return invalidId(res, 'task ID');
  const task = workspace.tasks.id(req.params.taskId);
  if (!task) return res.status(404).json({ success: false, error: 'Task not found.' });
  const result = task.toObject();
  if (role === 'client') delete result.privateNotes;
  return res.json({ success: true, task: result });
});

router.post('/workspaces/:workspaceId/invitations', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const ownerRole = requireWorkspaceRole(workspace, req.authUser, ['owner']);
  if (ownerRole !== 'owner') return res.status(403).json({ success: false, error: 'Only the workspace owner can invite members.' });
  const parsed = invitationSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid invitation.');
  const inviteeAccount = await User.findOne({ email: parsed.data.email.toLowerCase(), status: 'active' }).select('roles');
  if (inviteeAccount && !invitationRoleAllowed({ roles: inviteeAccount.roles }, parsed.data.role)) {
    return res.status(400).json({ success: false, error: 'Client accounts can only receive client invitations.' });
  }
  if (parsed.data.email.toLowerCase() === req.authUser.email.toLowerCase()) return res.status(400).json({ success: false, error: 'You are already the workspace owner.' });
  const alreadyMember = await User.findOne({ email: parsed.data.email.toLowerCase() }).select('_id');
  if (alreadyMember && workspace.collaborators.some(item => String(item.userId) === String(alreadyMember._id))) return res.status(409).json({ success: false, error: 'This account is already a collaborator.' });
  const { invitation, token } = await createInvitation({ workspace, user: req.authUser, input: parsed.data });
  await audit(req, 'studio.invitation.created', 'studio_invitation', invitation._id, { workspaceId: workspace._id, role: invitation.role });
  return res.status(201).json({ success: true, invitation: { id: invitation._id, email: invitation.inviteeEmail, role: invitation.role, expiresAt: invitation.expiresAt }, token });
});

router.get('/workspaces/:workspaceId/invitations', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  if (requireWorkspaceRole(workspace, req.authUser, ['owner']) !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the workspace owner can view workspace invitations.' });
  }
  const { page, limit } = pageOf(req.query);
  const filter = { workspaceId: workspace._id };
  const [invitations, total] = await Promise.all([
    StudioInvitation.find(filter).select('-tokenHash').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    StudioInvitation.countDocuments(filter)
  ]);
  return res.json({ success: true, invitations, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.delete('/workspaces/:workspaceId/invitations/:invitationId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  if (requireWorkspaceRole(workspace, req.authUser, ['owner']) !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the workspace owner can revoke invitations.' });
  }
  if (!validId(req.params.invitationId)) return invalidId(res, 'invitation ID');
  const invitation = await StudioInvitation.findOneAndDelete({
    _id: req.params.invitationId,
    workspaceId: workspace._id,
    acceptedAt: null
  });
  if (!invitation) return res.status(404).json({ success: false, error: 'Pending invitation not found.' });
  await addActivity(workspace._id, req.authUser.id, 'invitation.revoked', 'A pending invitation was revoked.', 'internal');
  await audit(req, 'studio.invitation.revoked', 'studio_invitation', invitation._id, { workspaceId: workspace._id });
  return res.json({ success: true });
});

router.delete('/workspaces/:workspaceId/collaborators/:userId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  if (requireWorkspaceRole(workspace, req.authUser, ['owner']) !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the workspace owner can remove collaborators.' });
  }
  if (!validId(req.params.userId)) return invalidId(res, 'user ID');
  if (String(workspace.ownerId) === req.params.userId) return res.status(400).json({ success: false, error: 'The owner cannot be removed.' });
  const before = workspace.collaborators.length;
  workspace.collaborators = workspace.collaborators.filter(item => String(item.userId) !== req.params.userId);
  if (before === workspace.collaborators.length) return res.status(404).json({ success: false, error: 'Collaborator not found.' });
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'collaborator.removed', 'A collaborator was removed.', 'internal');
  await audit(req, 'studio.collaborator.removed', 'studio_workspace', workspace._id, { userId: req.params.userId });
  return res.json({ success: true });
});

router.post('/invitations/accept', async (req, res) => {
  const parsed = acceptInvitationSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid invitation token.');
  const workspace = await acceptInvitation({ token: parsed.data.token, user: req.authUser });
  await audit(req, 'studio.invitation.accepted', 'studio_workspace', workspace._id);
  return res.json({ success: true, workspace: publicWorkspace(workspace, req.authUser.id) });
});

router.get('/workspaces/:workspaceId/tasks', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  const { page, limit } = pageOf(req.query);
  let items = workspace.tasks.slice().sort((a, b) => b.createdAt - a.createdAt);
  if (role === 'client') items = items.map(task => { const safe = task.toObject(); delete safe.privateNotes; return safe; });
  const total = items.length;
  return res.json({ success: true, tasks: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.post('/workspaces/:workspaceId/tasks', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  const parsed = taskCreateSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid task.');
  const data = parsed.data;
  if (data.assigneeId && String(data.assigneeId) !== String(workspace.ownerId) && !workspace.collaborators.some(item => String(item.userId) === data.assigneeId)) return res.status(400).json({ success: false, error: 'Assignee must belong to this workspace.' });
  workspace.tasks.push({ ...data, dueAt: data.dueAt ? new Date(data.dueAt) : null, createdBy: req.authUser.id });
  await workspace.save();
  const task = workspace.tasks.at(-1);
  await addActivity(workspace._id, req.authUser.id, 'task.created', `Task created: ${task.title}.`);
  await audit(req, 'studio.task.created', 'studio_task', task._id, { workspaceId: workspace._id });
  return res.status(201).json({ success: true, task });
});

router.patch('/workspaces/:workspaceId/tasks/:taskId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  if (!validId(req.params.taskId)) return invalidId(res, 'task ID');
  const parsed = taskUpdateSchema.safeParse(req.body);
  if (!parsed.success || !Object.keys(parsed.data || {}).length) return parsed.success ? res.status(400).json({ success: false, error: 'Empty task update.' }) : invalidBody(res, parsed, 'Invalid task update.');
  const task = workspace.tasks.id(req.params.taskId);
  if (!task) return res.status(404).json({ success: false, error: 'Task not found.' });
  if (parsed.data.assigneeId && String(parsed.data.assigneeId) !== String(workspace.ownerId) && !workspace.collaborators.some(item => String(item.userId) === parsed.data.assigneeId)) return res.status(400).json({ success: false, error: 'Assignee must belong to this workspace.' });
  Object.assign(task, parsed.data);
  if (parsed.data.dueAt !== undefined) task.dueAt = parsed.data.dueAt ? new Date(parsed.data.dueAt) : null;
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'task.updated', `Task updated: ${task.title}.`);
  await audit(req, 'studio.task.updated', 'studio_task', task._id, { workspaceId: workspace._id });
  return res.json({ success: true, task });
});

router.delete('/workspaces/:workspaceId/tasks/:taskId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  if (!validId(req.params.taskId)) return invalidId(res, 'task ID');
  const task = workspace.tasks.id(req.params.taskId);
  if (!task) return res.status(404).json({ success: false, error: 'Task not found.' });
  const title = task.title;
  task.deleteOne();
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'task.deleted', `Task deleted: ${title}.`);
  await audit(req, 'studio.task.deleted', 'studio_task', req.params.taskId, { workspaceId: workspace._id });
  return res.json({ success: true });
});

router.get('/workspaces/:workspaceId/media', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  const { page, limit } = pageOf(req.query);
  let items = workspace.media.slice().sort((a, b) => b.createdAt - a.createdAt);
  if (role === 'client') items = items.filter(item => item.visibility === 'client');
  const total = items.length;
  return res.json({ success: true, media: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.post('/workspaces/:workspaceId/media', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  const parsed = mediaCreateSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid media reference.');
  workspace.media.push({ ...parsed.data, addedBy: req.authUser.id });
  await workspace.save();
  const media = workspace.media.at(-1);
  await addActivity(workspace._id, req.authUser.id, 'media.added', `Media added: ${media.title}.`, media.visibility);
  await audit(req, 'studio.media.created', 'studio_media', media._id, { workspaceId: workspace._id, type: media.type });
  return res.status(201).json({ success: true, media });
});

router.delete('/workspaces/:workspaceId/media/:mediaId', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  if (!validId(req.params.mediaId)) return invalidId(res, 'media ID');
  const media = workspace.media.id(req.params.mediaId);
  if (!media) return res.status(404).json({ success: false, error: 'Media not found.' });
  media.deleteOne();
  await workspace.save();
  await addActivity(workspace._id, req.authUser.id, 'media.removed', 'A media reference was removed.', 'internal');
  await audit(req, 'studio.media.deleted', 'studio_media', req.params.mediaId, { workspaceId: workspace._id });
  return res.json({ success: true });
});

router.get('/workspaces/:workspaceId/submissions', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  const { page, limit } = pageOf(req.query);
  const filter = { workspaceId: workspace._id };
  const [items, total] = await Promise.all([
    StudioSubmission.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    StudioSubmission.countDocuments(filter)
  ]);
  const visibleMediaIds = workspace.media
    .filter(media => role !== 'client' || media.visibility === 'client')
    .map(media => media._id);
  return res.json({ success: true, submissions: items.map(item => publicSubmission(item, role, visibleMediaIds)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.post('/workspaces/:workspaceId/submissions', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator']);
  const parsed = submissionSchema.safeParse(req.body);
  if (!parsed.success) return invalidBody(res, parsed, 'Invalid submission.');
  const allowedMediaIds = new Set(workspace.media.map(item => String(item._id)));
  if (parsed.data.mediaIds.some(id => !allowedMediaIds.has(id))) return res.status(400).json({ success: false, error: 'Submission media must belong to this workspace.' });
  const submission = await StudioSubmission.create({ ...parsed.data, workspaceId: workspace._id, submittedBy: req.authUser.id });
  await addActivity(workspace._id, req.authUser.id, 'submission.created', 'A new submission is ready for review.');
  await audit(req, 'studio.submission.created', 'studio_submission', submission._id, { workspaceId: workspace._id });
  const reviewers = [String(workspace.ownerId), ...workspace.collaborators.filter(item => item.role === 'client').map(item => String(item.userId))].filter(id => id !== req.authUser.id);
  await Promise.all(reviewers.map(recipientId => notifySafely({ recipientId, actorId: req.authUser.id, title: 'Submission ready for review', body: `${workspace.title} has a new submission.`, workspaceId: workspace._id })));
  return res.status(201).json({ success: true, submission: publicSubmission(submission, 'collaborator') });
});

router.get('/workspaces/:workspaceId/activity', async (req, res) => {
  const workspace = await loadWorkspace(req.params.workspaceId);
  const role = requireWorkspaceRole(workspace, req.authUser, ['owner', 'collaborator', 'client']);
  const { page, limit } = pageOf(req.query);
  const filter = { workspaceId: workspace._id };
  if (role === 'client') filter.visibility = 'client';
  const [items, total] = await Promise.all([
    StudioActivity.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorId', 'displayName').lean(),
    StudioActivity.countDocuments(filter)
  ]);
  return res.json({ success: true, activity: items.map(item => ({ ...item, id: String(item._id), actor: item.actorId ? { id: String(item.actorId._id), displayName: item.actorId.displayName } : null })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.use(async (error, req, res, _next) => {
  if (error instanceof StudioError && error.status === 403) {
    await recordAuditSafely(recordAudit, req, {
      action: 'studio.authorization.denied',
      outcome: 'denied',
      targetType: 'studio_workspace',
      targetId: req.params?.workspaceId || req.originalUrl,
      metadata: { method: req.method, reason: error.message }
    });
  }
  return replyStudioError(error, res);
});

export default router;