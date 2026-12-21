import mongoose from 'mongoose';
import { STUDIO_WORKSPACE_ROLES } from './studio.permissions.js';

const objectId = mongoose.Schema.Types.ObjectId;

const briefSchema = new mongoose.Schema({
  goals: { type: String, trim: true, maxlength: 5000, default: '' },
  audience: { type: String, trim: true, maxlength: 2000, default: '' },
  deliverables: { type: [String], default: [], validate: value => value.length <= 30 },
  constraints: { type: String, trim: true, maxlength: 3000, default: '' },
  internalNotes: { type: String, trim: true, maxlength: 5000, default: '' }
}, { _id: false });

const collaboratorSchema = new mongoose.Schema({
  userId: { type: objectId, ref: 'User', required: true },
  role: { type: String, enum: [STUDIO_WORKSPACE_ROLES.COLLABORATOR, STUDIO_WORKSPACE_ROLES.CLIENT], required: true },
  addedBy: { type: objectId, ref: 'User', required: true },
  joinedAt: { type: Date, default: Date.now }
}, { _id: false });

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 3000, default: '' },
  status: { type: String, enum: ['todo', 'in_progress', 'blocked', 'done'], default: 'todo' },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
  dueAt: { type: Date, default: null },
  assigneeId: { type: objectId, ref: 'User', default: null },
  privateNotes: { type: String, trim: true, maxlength: 3000, default: '' },
  createdBy: { type: objectId, ref: 'User', required: true }
}, { timestamps: true });

const mediaSchema = new mongoose.Schema({
  type: { type: String, enum: ['image', 'video', 'document', 'link'], required: true },
  url: { type: String, required: true, maxlength: 1000 },
  title: { type: String, trim: true, required: true, maxlength: 160 },
  version: { type: Number, min: 1, default: 1 },
  visibility: { type: String, enum: ['internal', 'client'], default: 'client' },
  addedBy: { type: objectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now }
}, { _id: true });

const workspaceSchema = new mongoose.Schema({
  portfolioProjectId: {
    type: objectId,
    ref: 'PortfolioProject',
    required: true,
    immutable: true,
    unique: true
  },
  ownerId: { type: objectId, ref: 'User', required: true, immutable: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
  brief: { type: briefSchema, default: () => ({}) },
  stage: {
    type: String,
    enum: ['discovery', 'concept', 'design', 'review', 'revision', 'complete'],
    default: 'discovery',
    index: true
  },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
  deadline: { type: Date, default: null, index: true },
  archivedAt: { type: Date, default: null, index: true },
  collaborators: { type: [collaboratorSchema], default: [] },
  tasks: { type: [taskSchema], default: [] },
  media: { type: [mediaSchema], default: [] }
}, { timestamps: true, versionKey: false });

workspaceSchema.index({ ownerId: 1, updatedAt: -1 });
workspaceSchema.index({ 'collaborators.userId': 1, updatedAt: -1 });

const invitationSchema = new mongoose.Schema({
  workspaceId: { type: objectId, ref: 'StudioWorkspace', required: true, index: true },
  inviteeEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  role: { type: String, enum: [STUDIO_WORKSPACE_ROLES.COLLABORATOR, STUDIO_WORKSPACE_ROLES.CLIENT], required: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  invitedBy: { type: objectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  acceptedAt: { type: Date, default: null },
  acceptedBy: { type: objectId, ref: 'User', default: null }
}, { timestamps: true, versionKey: false });

invitationSchema.index({ workspaceId: 1, inviteeEmail: 1, acceptedAt: 1 });

const activitySchema = new mongoose.Schema({
  workspaceId: { type: objectId, ref: 'StudioWorkspace', required: true, index: true },
  actorId: { type: objectId, ref: 'User', required: true },
  action: { type: String, required: true, maxlength: 100 },
  summary: { type: String, required: true, maxlength: 500 },
  visibility: { type: String, enum: ['internal', 'client'], default: 'client' },
  createdAt: { type: Date, default: Date.now, index: true }
}, { versionKey: false });

activitySchema.index({ workspaceId: 1, createdAt: -1 });

const reviewSchema = new mongoose.Schema({
  reviewerId: { type: objectId, ref: 'User', required: true },
  decision: { type: String, enum: ['approved', 'changes_requested'], required: true },
  feedback: { type: String, trim: true, maxlength: 3000, default: '' },
  privateNotes: { type: String, trim: true, maxlength: 3000, default: '' },
  createdAt: { type: Date, default: Date.now }
}, { _id: true });

const submissionSchema = new mongoose.Schema({
  workspaceId: { type: objectId, ref: 'StudioWorkspace', required: true, index: true },
  submittedBy: { type: objectId, ref: 'User', required: true },
  message: { type: String, trim: true, required: true, maxlength: 3000 },
  mediaIds: { type: [objectId], default: [] },
  status: { type: String, enum: ['submitted', 'approved', 'changes_requested'], default: 'submitted', index: true },
  reviews: { type: [reviewSchema], default: [] }
}, { timestamps: true, versionKey: false });

submissionSchema.index({ workspaceId: 1, createdAt: -1 });

export const StudioWorkspace = mongoose.model('StudioWorkspace', workspaceSchema);
export const StudioInvitation = mongoose.model('StudioInvitation', invitationSchema);
export const StudioActivity = mongoose.model('StudioActivity', activitySchema);
export const StudioSubmission = mongoose.model('StudioSubmission', submissionSchema);