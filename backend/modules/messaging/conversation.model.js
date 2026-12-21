import mongoose from 'mongoose';

const contextSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['general', 'product', 'service', 'order', 'commission'],
    default: 'general'
  },
  referenceId: {
    type: String,
    default: '',
    maxlength: 120
  },
  title: {
    type: String,
    default: '',
    maxlength: 200
  }
}, { _id: false });

const conversationSchema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true
  },
  sellerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true
  },
  startedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true
  },
  context: {
    type: contextSchema,
    default: () => ({ type: 'general' })
  },
  lastMessage: {
    type: String,
    default: '',
    maxlength: 300
  },
  lastMessageAt: {
    type: Date,
    default: null
  },
  lastMessageBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  customerLastReadAt: {
    type: Date,
    default: null
  },
  sellerLastReadAt: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ['open', 'closed'],
    default: 'open'
  }
}, {
  timestamps: true,
  versionKey: false
});

conversationSchema.index(
  { customerId: 1, sellerId: 1, 'context.type': 1, 'context.referenceId': 1 },
  { name: 'conversation_participants_context' }
);

conversationSchema.index({ customerId: 1, lastMessageAt: -1 });
conversationSchema.index({ sellerId: 1, lastMessageAt: -1 });

export default mongoose.model('Conversation', conversationSchema);
