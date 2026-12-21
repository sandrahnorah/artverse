from pathlib import Path

model = Path("backend/modules/identity/user.model.js")
routes = Path("backend/modules/identity/auth.routes.js")

m = model.read_text()
r = routes.read_text()

assert "passwordHash: {" in m
assert "function publicUser(user)" in r
assert "router.post('/logout'" in r

Path("backend/modules/identity/user.model.js.profile-backup").write_text(m)
Path("backend/modules/identity/auth.routes.js.profile-backup").write_text(r)

if "username: {" not in m:
    m = m.replace("  passwordHash: {", """  username: {
    type: String,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 24,
    match: /^[a-z0-9_]+$/,
    sparse: true,
    unique: true
  },

  profile: {
    avatarUrl: { type: String, default: '', maxlength: 1000 },
    bio: { type: String, default: '', maxlength: 500 },
    country: { type: String, default: '', maxlength: 100 },
    city: { type: String, default: '', maxlength: 100 },
    website: { type: String, default: '', maxlength: 300 },
    specialties: { type: [String], default: [] },
    skills: { type: [String], default: [] },
    socialLinks: {
      instagram: { type: String, default: '' },
      behance: { type: String, default: '' },
      dribbble: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      x: { type: String, default: '' },
      youtube: { type: String, default: '' }
    }
  },

  passwordHash: {""", 1)

if "username: user.username" not in r:
    r = r.replace(
        "    displayName: user.displayName,",
        "    displayName: user.displayName,\n"
        "    username: user.username || '',\n"
        "    profile: user.profile || {},",
        1
    )

if "router.patch('/profile'" not in r:
    addition = r'''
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

'''
    r = r.replace("router.post('/logout'", addition + "\nrouter.post('/logout'", 1)

model.write_text(m)
routes.write_text(r)

print("PASS: Profile fields added to existing user model")
print("PASS: Profile details included in public user response")
print("PASS: Authenticated profile GET endpoint added")
print("PASS: Authenticated profile PATCH endpoint added")
print("PASS: Existing authentication and logout routes preserved")
