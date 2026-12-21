
import mongoose from 'mongoose';

const mediaSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['image', 'video'],
    required: true
  },
  url: {
    type: String,
    required: true,
    maxlength: 1000
  },
  caption: {
    type: String,
    trim: true,
    maxlength: 200,
    default: ''
  }
}, { _id: true });

const linkSchema = new mongoose.Schema({
  label: {
    type: String,
    trim: true,
    maxlength: 60,
    required: true
  },
  url: {
    type: String,
    maxlength: 1000,
    required: true
  }
}, { _id: false });

const caseStudySchema = new mongoose.Schema({
  problem: { type: String, maxlength: 3000, default: '' },
  concept: { type: String, maxlength: 3000, default: '' },
  process: { type: String, maxlength: 5000, default: '' },
  solution: { type: String, maxlength: 3000, default: '' },
  outcome: { type: String, maxlength: 3000, default: '' }
}, { _id: false });

const projectSchema = new mongoose.Schema({
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
    index: true
  },

  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 120
  },

  summary: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ''
  },

  description: {
    type: String,
    trim: true,
    maxlength: 10000,
    default: ''
  },

  category: {
    type: String,
    trim: true,
    maxlength: 60,
    default: 'Other'
  },

  tags: {
    type: [String],
    default: [],
    validate: value => value.length <= 20
  },

  tools: {
    type: [String],
    default: [],
    validate: value => value.length <= 20
  },

  role: {
    type: String,
    trim: true,
    maxlength: 120,
    default: ''
  },

  coverUrl: {
    type: String,
    maxlength: 1000,
    default: ''
  },

  media: {
    type: [mediaSchema],
    default: [],
    validate: value => value.length <= 20
  },

  caseStudy: {
    type: caseStudySchema,
    default: () => ({})
  },

  links: {
    type: [linkSchema],
    default: [],
    validate: value => value.length <= 10
  },

  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
    index: true
  },

  visibility: {
    type: String,
    enum: ['private', 'public'],
    default: 'private',
    index: true
  },

  featured: {
    type: Boolean,
    default: false
  },

  publishedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  versionKey: false
});

projectSchema.index({ ownerId: 1, updatedAt: -1 });
projectSchema.index({
  ownerId: 1,
  status: 1,
  visibility: 1,
  featured: -1
});

export default mongoose.model('PortfolioProject', projectSchema);
