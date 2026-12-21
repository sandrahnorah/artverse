import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

import { config } from '../../config/env.js';
import { sessionCookieClearOptionsFor } from '../../config/session-cookie.js';
import User from './user.model.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false
});

const registerSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});

function publicUser(user) {
  return {
    id: user._id.toString(),
    displayName: user.displayName,
    username: user.username || '',
    profile: user.profile || {},
    email: user.email,
    roles: user.roles,
    status: user.status,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt
  };
}

async function establishSession(req, user) {
  await new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      resolve();
    });
  });

  req.session.userId = user._id.toString();

  await new Promise((resolve, reject) => {
    req.session.save(error => {
      if (error) return reject(error);
      resolve();
    });
  });
}

router.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid registration information',
      details: parsed.error.flatten().fieldErrors
    });
  }

  const { displayName, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const existing = await User.exists({ email: normalizedEmail });

  if (existing) {
    return res.status(409).json({
      success: false,
      error: 'Unable to register with these details'
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  let user;

  try {
    user = await User.create({
      displayName,
      email: normalizedEmail,
      passwordHash,
      roles: ['member']
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: 'Unable to register with these details'
      });
    }

    throw error;
  }

  await establishSession(req, user);

  return res.status(201).json({
    success: true,
    message: 'ARTVERSE account created successfully',
    user: publicUser(user)
  });
});

router.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid login information'
    });
  }

  const email = parsed.data.email.toLowerCase();

  const user = await User.findOne({ email })
    .select('+passwordHash');

  const validPassword = user
    ? await bcrypt.compare(parsed.data.password, user.passwordHash)
    : false;

  if (!user || !validPassword || user.status !== 'active') {
    return res.status(401).json({
      success: false,
      error: 'Invalid email or password'
    });
  }

  user.lastLoginAt = new Date();
  await user.save();

  await establishSession(req, user);

  return res.json({
    success: true,
    message: 'Login successful',
    user: publicUser(user)
  });
});

router.get('/me', async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required'
    });
  }

  const user = await User.findById(req.session.userId);

  if (!user || user.status !== 'active') {
    return res.status(401).json({
      success: false,
      error: 'Account unavailable'
    });
  }

  return res.json({
    success: true,
    user: publicUser(user)
  });
});


const profileUrl = z.string().trim().max(300).refine(
  value => value === '' || /^https:\/\//i.test(value),
  'Use an HTTPS URL'
);

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(100).optional(),
  username: z.string().trim().toLowerCase()
    .min(3).max(24).regex(/^[a-z0-9_]+$/).optional(),
  profile: z.object({
    bio: z.string().trim().max(500).optional(),
    country: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
    website: profileUrl.optional(),
    avatarUrl: z.string().trim().max(1000).refine(
      value => value === '' || /^https:\/\//i.test(value)
    ).optional(),
    specialties: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    socialLinks: z.object({
      instagram: profileUrl.optional(),
      behance: profileUrl.optional(),
      dribbble: profileUrl.optional(),
      linkedin: profileUrl.optional(),
      x: profileUrl.optional(),
      youtube: profileUrl.optional()
    }).strict().optional()
  }).strict().optional()
}).strict();

router.get('/profile', async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({
      success: false, error: 'Authentication required'
    });
  }

  const user = await User.findById(req.session.userId);

  if (!user || user.status !== 'active') {
    return res.status(401).json({
      success: false, error: 'Account unavailable'
    });
  }

  return res.json({ success: true, user: publicUser(user) });
});

router.patch('/profile', async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({
      success: false, error: 'Authentication required'
    });
  }

  const parsed = profileUpdateSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'Invalid profile information',
      details: parsed.error.flatten().fieldErrors
    });
  }

  const user = await User.findById(req.session.userId);

  if (!user || user.status !== 'active') {
    return res.status(401).json({
      success: false, error: 'Account unavailable'
    });
  }

  const { displayName, username, profile } = parsed.data;

  if (displayName !== undefined) user.displayName = displayName;
  if (username !== undefined) user.username = username;

  if (profile) {
    user.profile = user.profile || {};

    for (const [key, value] of Object.entries(profile)) {
      if (key === 'socialLinks') {
        user.profile.socialLinks = {
          ...(user.profile.socialLinks?.toObject?.() || user.profile.socialLinks || {}),
          ...value
        };
      } else {
        user.profile[key] = value;
      }
    }
  }

  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false, error: 'That username is already taken'
      });
    }
    throw error;
  }

  return res.json({
    success: true,
    message: 'Profile updated successfully',
    user: publicUser(user)
  });
});


router.post('/logout', async (req, res) => {
  if (!req.session) {
    return res.json({ success: true });
  }

  await new Promise((resolve, reject) => {
    req.session.destroy(error => {
      if (error) return reject(error);
      resolve();
    });
  });

  res.clearCookie('artverse.sid', sessionCookieClearOptionsFor(config.NODE_ENV));

  return res.json({
    success: true,
    message: 'Logged out successfully'
  });
});

export default router;
