const mongoose = require('mongoose');

// One line per amount credited to a trainer, for example a delivered course.
// The company keeps commissionRate percent of the gross amount; the trainer's
// share is added to the trainer's pending payout balance.
const TrainerEarningSchema = new mongoose.Schema({
  trainer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Trainer',
    required: true,
    index: true
  },
  grossAmount: {
    type: Number,
    required: true,
    min: 0.01
  },
  commissionRate: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  commissionAmount: {
    type: Number,
    required: true,
    min: 0
  },
  trainerAmount: {
    type: Number,
    required: true,
    min: 0
  },
  currency: {
    type: String,
    enum: ['USD'],
    default: 'USD'
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  reference: {
    type: String,
    trim: true,
    maxlength: 120
  },
  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, { timestamps: true });

TrainerEarningSchema.index({ createdAt: -1 });

module.exports = mongoose.model('TrainerEarning', TrainerEarningSchema);
