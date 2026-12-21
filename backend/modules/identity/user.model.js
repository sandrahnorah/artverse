import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  displayName: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100
  },

  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254
  },

  username: {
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

  passwordHash: {
    type: String,
    required: true,
    select: false
  },

  roles: {
    type: [{
      type: String,
      enum: [
        'member',
        'artist',
        'designer',
        'student',
        'instructor',
        'client',
        'seller',
        'agency',
        'curator',
        'moderator',
        'administrator',
        'super_administrator'
      ]
    }],
    default: ['member']
  },

  status: {
    type: String,
    enum: ['active', 'suspended', 'disabled'],
    default: 'active'
  },

  emailVerified: {
    type: Boolean,
    default: false
  },

  lastLoginAt: {
    type: Date,
    default: null
  }

}, {
  timestamps: true,
  versionKey: false
});

export default mongoose.model('User', userSchema);
