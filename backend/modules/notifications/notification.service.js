import mongoose from 'mongoose';
import Notification from './notification.model.js';

const TYPES = {
  message: 'messages',
  follow: 'social',
  comment: 'social',
  like: 'social',
  mention: 'social',
  project: 'portfolio',
  course: 'academy',
  assessment: 'academy',
  certificate: 'academy',
  order: 'marketplace',
  commission: 'marketplace',
  payment: 'payments',
  proposal: 'professional',
  invoice: 'professional',
  security: 'account',
  announcement: 'system',
  system: 'system'
};

function safeActionUrl(value) {
  if (!value) return '';

  if (
    typeof value !== 'string' ||
    value.length > 500 ||
    value.startsWith('//') ||
    /[\r\n\\]/.test(value)
  ) {
    return '';
  }

  if (value.startsWith('/') && !value.startsWith('/\\')) {
    return value;
  }

  try {
    const url = new URL(value);

    if (url.protocol === 'https:') return url.toString();
  } catch {
    return '';
  }

  return '';
}

/**
 * Trusted server-side notification creation.
 * Never expose this function through an unrestricted public endpoint.
 */
export async function createNotification({
  recipientId,
  actorId = null,
  type,
  title,
  body,
  actionUrl = '',
  data = {}
}) {
  if (!mongoose.isValidObjectId(recipientId)) {
    throw new Error('Invalid notification recipient.');
  }

  if (!Object.hasOwn(TYPES, type)) {
    throw new Error('Unsupported notification type.');
  }

  if (
    actorId &&
    !mongoose.isValidObjectId(actorId)
  ) {
    throw new Error('Invalid notification actor.');
  }

  const cleanTitle = String(title || '').trim().slice(0, 120);
  const cleanBody = String(body || '').trim().slice(0, 500);

  if (!cleanTitle || !cleanBody) {
    throw new Error('Notification title and body are required.');
  }

  return Notification.create({
    recipientId,
    actorId,
    type,
    category: TYPES[type],
    title: cleanTitle,
    body: cleanBody,
    actionUrl: safeActionUrl(actionUrl),
    data: data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {}
  });
}

export async function createSystemNotification({
  recipientIds,
  type = 'announcement',
  title,
  body,
  actionUrl = '',
  data = {}
}) {
  if (!Array.isArray(recipientIds) || recipientIds.length === 0) {
    throw new Error('At least one recipient is required.');
  }

  const uniqueIds = [...new Set(recipientIds.map(String))];

  if (
    uniqueIds.length > 1000 ||
    uniqueIds.some(id => !mongoose.isValidObjectId(id))
  ) {
    throw new Error('Invalid system notification recipients.');
  }

  if (!Object.hasOwn(TYPES, type)) {
    throw new Error('Unsupported notification type.');
  }

  const cleanTitle = String(title || '').trim().slice(0, 120);
  const cleanBody = String(body || '').trim().slice(0, 500);

  if (!cleanTitle || !cleanBody) {
    throw new Error('Notification title and body are required.');
  }

  return Notification.insertMany(uniqueIds.map(recipientId => ({
    recipientId,
    type,
    category: TYPES[type],
    title: cleanTitle,
    body: cleanBody,
    actionUrl: safeActionUrl(actionUrl),
    data
  })));
}
