import express from 'express';
import mongoose from 'mongoose';
import Notification from './notification.model.js';
import { requireAuth } from '../../middleware/authorization.js';

const router = express.Router();

router.use(requireAuth);

function ownerQuery(req) {
  return { recipientId: req.authUser._id };
}

function validId(value) {
  return mongoose.isValidObjectId(value);
}

function publicNotification(item) {
  return {
    id: item._id.toString(),
    type: item.type,
    category: item.category,
    title: item.title,
    body: item.body,
    actionUrl: item.actionUrl,
    data: item.data || {},
    readAt: item.readAt,
    isRead: Boolean(item.readAt),
    createdAt: item.createdAt
  };
}

// Unread count
router.get('/unread-count', async (req, res, next) => {
  try {
    const unreadCount = await Notification.countDocuments({
      ...ownerQuery(req),
      readAt: null
    });

    res.json({
      success: true,
      unreadCount
    });
  } catch (error) {
    next(error);
  }
});

// List notifications with pagination and filters
router.get('/', async (req, res, next) => {
  try {
    const limit = Math.min(
      Math.max(Number.parseInt(req.query.limit, 10) || 20, 1),
      50
    );

    const page = Math.max(
      Number.parseInt(req.query.page, 10) || 1,
      1
    );

    const query = { ...ownerQuery(req) };

    if (req.query.category) {
      const allowed = [
        'messages', 'social', 'portfolio', 'academy',
        'marketplace', 'professional', 'payments',
        'account', 'system'
      ];

      if (!allowed.includes(req.query.category)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid notification category.'
        });
      }

      query.category = req.query.category;
    }

    if (req.query.read === 'true') query.readAt = { $ne: null };
    if (req.query.read === 'false') query.readAt = null;

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Notification.countDocuments(query),

      Notification.countDocuments({
        ...ownerQuery(req),
        readAt: null
      })
    ]);

    res.json({
      success: true,
      notifications: items.map(publicNotification),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      },
      unreadCount
    });
  } catch (error) {
    next(error);
  }
});

// Mark all notifications as read
router.patch('/read-all', async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      {
        ...ownerQuery(req),
        readAt: null
      },
      { $set: { readAt: new Date() } }
    );

    res.json({
      success: true,
      modifiedCount: result.modifiedCount
    });
  } catch (error) {
    next(error);
  }
});

// Delete all read notifications
router.delete('/read', async (req, res, next) => {
  try {
    const result = await Notification.deleteMany({
      ...ownerQuery(req),
      readAt: { $ne: null }
    });

    res.json({
      success: true,
      deletedCount: result.deletedCount
    });
  } catch (error) {
    next(error);
  }
});

// Mark one notification as read
router.patch('/:id/read', async (req, res, next) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.'
      });
    }

    const item = await Notification.findOneAndUpdate(
      {
        _id: req.params.id,
        ...ownerQuery(req)
      },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.'
      });
    }

    res.json({
      success: true,
      notification: publicNotification(item)
    });
  } catch (error) {
    next(error);
  }
});

// Delete one notification
router.delete('/:id', async (req, res, next) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.'
      });
    }

    const item = await Notification.findOneAndDelete({
      _id: req.params.id,
      ...ownerQuery(req)
    });

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.'
      });
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export default router;
