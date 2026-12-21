import { Router } from 'express';
import mongoose from 'mongoose';

import User from '../identity/user.model.js';
import Conversation from './conversation.model.js';
import Message from './message.model.js';

import { requireAuth } from '../../middleware/authorization.js';
import { recordAudit } from '../../services/audit.service.js';

import {
  startConversationSchema,
  createMessageSchema,
  paginationSchema
} from './messaging.validation.js';

const router = Router();

router.use(requireAuth);

function isSeller(user) {
  return (user.roles || []).includes('seller');
}

function isParticipant(conversation, userId) {
  return conversation.customerId.toString() === userId ||
    conversation.sellerId.toString() === userId;
}

function publicMessage(message) {
  return {
    id: message._id.toString(),
    senderId: message.senderId.toString(),
    body: message.deletedAt ? 'This message was deleted.' : message.body,
    attachments: message.deletedAt ? [] : message.attachments,
    readAt: message.readAt,
    createdAt: message.createdAt,
    editedAt: message.editedAt,
    deleted: Boolean(message.deletedAt)
  };
}

function publicConversation(conversation, currentUserId) {
  const customerSide = conversation.customerId.toString() === currentUserId;

  return {
    id: conversation._id.toString(),
    customerId: conversation.customerId.toString(),
    sellerId: conversation.sellerId.toString(),
    otherParticipant: customerSide
      ? conversation.seller
      : conversation.customer,
    context: conversation.context,
    lastMessage: conversation.lastMessage,
    lastMessageAt: conversation.lastMessageAt,
    lastMessageBy: conversation.lastMessageBy,
    unread: Boolean(
      conversation.lastMessageAt &&
      conversation.lastMessageBy?.toString() !== currentUserId &&
      (
        !(customerSide
          ? conversation.customerLastReadAt
          : conversation.sellerLastReadAt) ||
        new Date(conversation.lastMessageAt) >
        new Date(customerSide
          ? conversation.customerLastReadAt
          : conversation.sellerLastReadAt)
      )
    ),
    status: conversation.status,
    createdAt: conversation.createdAt
  };
}

async function loadConversation(id, userId) {
  if (!mongoose.isValidObjectId(id)) return null;

  const conversation = await Conversation.findById(id);

  if (!conversation || !isParticipant(conversation, userId)) {
    return null;
  }

  return conversation;
}

// Start or retrieve an existing customer-seller conversation.
router.post('/conversations', async (req, res) => {
  const parsed = startConversationSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid conversation details.',
      details: parsed.error.issues
    });
  }

  const { recipientId, context } = parsed.data;
  const currentId = req.authUser.id;

  if (recipientId === currentId) {
    return res.status(400).json({
      success: false,
      error: 'You cannot start a conversation with yourself.'
    });
  }

  const recipient = await User.findById(recipientId)
    .select('_id displayName username roles status profile.avatarUrl');

  if (!recipient || recipient.status !== 'active') {
    return res.status(404).json({
      success: false,
      error: 'Recipient not found.'
    });
  }

  const senderIsSeller = isSeller(req.authUser);
  const recipientIsSeller = isSeller(recipient);

  if (senderIsSeller === recipientIsSeller) {
    return res.status(403).json({
      success: false,
      error: 'Messaging requires one customer and one seller.'
    });
  }

  const customerId = senderIsSeller ? recipient._id : req.authUser._id;
  const sellerId = senderIsSeller ? req.authUser._id : recipient._id;

  const normalizedContext = context || { type: 'general', referenceId: '', title: '' };

  let conversation = await Conversation.findOne({
    customerId,
    sellerId,
    'context.type': normalizedContext.type,
    'context.referenceId': normalizedContext.referenceId || ''
  });

  let created = false;

  if (!conversation) {
    conversation = await Conversation.create({
      customerId,
      sellerId,
      startedBy: req.authUser._id,
      context: normalizedContext
    });
    created = true;

    await recordAudit(req, {
      action: 'messaging.conversation.created',
      outcome: 'success',
      targetType: 'conversation',
      targetId: conversation._id.toString(),
      metadata: {
        customerId: customerId.toString(),
        sellerId: sellerId.toString(),
        contextType: normalizedContext.type
      }
    });
  }

  return res.status(created ? 201 : 200).json({
    success: true,
    created,
    conversation: {
      id: conversation._id.toString(),
      customerId: conversation.customerId.toString(),
      sellerId: conversation.sellerId.toString(),
      context: conversation.context,
      status: conversation.status
    }
  });
});

// List only conversations belonging to the authenticated participant.
router.get('/conversations', async (req, res) => {
  const currentId = req.authUser.id;

  const conversations = await Conversation.find({
    $or: [{ customerId: currentId }, { sellerId: currentId }]
  })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .limit(100)
    .populate('customerId', 'displayName username profile.avatarUrl')
    .populate('sellerId', 'displayName username profile.avatarUrl')
    .lean();

  return res.json({
    success: true,
    conversations: conversations.map(item => publicConversation({
      ...item,
      customer: item.customerId,
      seller: item.sellerId,
      customerId: item.customerId._id,
      sellerId: item.sellerId._id
    }, currentId))
  });
});

// Read messages in a conversation.
router.get('/conversations/:id/messages', async (req, res) => {
  const conversation = await loadConversation(req.params.id, req.authUser.id);

  if (!conversation) {
    return res.status(404).json({
      success: false,
      error: 'Conversation not found.'
    });
  }

  const parsed = paginationSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid pagination parameters.'
    });
  }

  const { limit, before } = parsed.data;
  const filter = { conversationId: conversation._id };

  if (before) filter.createdAt = { $lt: new Date(before) };

  const messages = await Message.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return res.json({
    success: true,
    messages: messages.reverse().map(publicMessage)
  });
});

// Send a message.
router.post('/conversations/:id/messages', async (req, res) => {
  const conversation = await loadConversation(req.params.id, req.authUser.id);

  if (!conversation) {
    return res.status(404).json({
      success: false,
      error: 'Conversation not found.'
    });
  }

  if (conversation.status !== 'open') {
    return res.status(403).json({
      success: false,
      error: 'This conversation is closed.'
    });
  }

  const parsed = createMessageSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid message.',
      details: parsed.error.issues
    });
  }

  const message = await Message.create({
    conversationId: conversation._id,
    senderId: req.authUser._id,
    body: parsed.data.body,
    attachments: parsed.data.attachments
  });

  conversation.lastMessage = parsed.data.body.slice(0, 300);
  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessageBy = req.authUser._id;

  await conversation.save();

  await recordAudit(req, {
    action: 'messaging.message.sent',
    outcome: 'success',
    targetType: 'conversation',
    targetId: conversation._id.toString(),
    metadata: {
      messageId: message._id.toString(),
      attachmentCount: parsed.data.attachments.length
    }
  });

  return res.status(201).json({
    success: true,
    message: publicMessage(message)
  });
});

// Mark messages from the other participant as read.
router.patch('/conversations/:id/read', async (req, res) => {
  const conversation = await loadConversation(req.params.id, req.authUser.id);

  if (!conversation) {
    return res.status(404).json({
      success: false,
      error: 'Conversation not found.'
    });
  }

  const currentId = req.authUser.id;
  const now = new Date();

  await Message.updateMany({
    conversationId: conversation._id,
    senderId: { $ne: req.authUser._id },
    readAt: null
  }, {
    $set: { readAt: now }
  });

  if (conversation.customerId.toString() === currentId) {
    conversation.customerLastReadAt = now;
  } else {
    conversation.sellerLastReadAt = now;
  }

  await conversation.save();

  return res.json({
    success: true,
    readAt: now
  });
});

// Close a conversation. Either participant can close it.
router.patch('/conversations/:id/close', async (req, res) => {
  const conversation = await loadConversation(req.params.id, req.authUser.id);

  if (!conversation) {
    return res.status(404).json({
      success: false,
      error: 'Conversation not found.'
    });
  }

  conversation.status = 'closed';
  await conversation.save();

  await recordAudit(req, {
    action: 'messaging.conversation.closed',
    outcome: 'success',
    targetType: 'conversation',
    targetId: conversation._id.toString()
  });

  return res.json({
    success: true,
    status: conversation.status
  });
});

export default router;
