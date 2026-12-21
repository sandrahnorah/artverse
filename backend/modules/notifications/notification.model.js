import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
    index: true
  },

  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  type: {
    type: String,
    enum: [
      'message',
      'follow',
      'comment',
      'like',
      'mention',
      'project',
      'course',
      'assessment',
      'certificate',
      'order',
      'commission',
      'payment',
      'proposal',
      'invoice',
      'security',
      'announcement',
      'system'
    ],
    required: true
  },

  category: {
    type: String,
    enum: [
      'messages',
      'social',
      'portfolio',
      'academy',
      'marketplace',
      'professional',
      'payments',
      'account',
      'system'
    ],
    required: true
  },

  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },

  body: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },

  actionUrl: {
    type: String,
    default: '',
    maxlength: 500
  },

  data: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },

  readAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  versionKey: false
});

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, category: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
