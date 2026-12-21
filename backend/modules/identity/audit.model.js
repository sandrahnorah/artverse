import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  actorId: {
    type: String,
    default: null,
    index: true
  },

  actorEmail: {
    type: String,
    default: null
  },

  action: {
    type: String,
    required: true,
    trim: true,
    maxlength: 150
  },

  targetType: {
    type: String,
    default: null,
    maxlength: 100
  },

  targetId: {
    type: String,
    default: null,
    maxlength: 150
  },

  outcome: {
    type: String,
    enum: ['success', 'denied', 'failure'],
    required: true
  },

  ipAddress: {
    type: String,
    default: null
  },

  userAgent: {
    type: String,
    default: null,
    maxlength: 500
  },

  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  timestamps: true,
  versionKey: false,
  strict: true
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1 });

export default mongoose.models.AuditLog ||
  mongoose.model('AuditLog', auditLogSchema);
