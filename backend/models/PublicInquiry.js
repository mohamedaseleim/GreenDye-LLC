const mongoose = require('mongoose');

const PublicInquirySchema =
  new mongoose.Schema(
    {
      fullName: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 120
      },

      phone: {
        type: String,
        required: true,
        trim: true,
        maxlength: 16,
        index: true
      },

      request: {
        type: String,
        required: true,
        trim: true,
        minlength: 10,
        maxlength: 5000
      },

      smsConsent: {
        type: Boolean,
        required: true,
        default: false,
        index: true
      },

      smsConsentAt: {
        type: Date,
        default: null
      },

      smsConsentVersion: {
        type: String,
        required: true,
        trim: true,
        maxlength: 40
      },

      smsConsentSource: {
        type: String,
        default: null,
        trim: true,
        maxlength: 300
      },

      smsConsentTextHash: {
        type: String,
        required: true,
        trim: true,
        minlength: 64,
        maxlength: 64,
        select: false
      },

      sourcePage: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
      },

      status: {
        type: String,
        enum: [
          'new',
          'in_progress',
          'resolved',
          'spam'
        ],
        default: 'new',
        index: true
      },

      ipHash: {
        type: String,
        trim: true,
        maxlength: 64,
        select: false
      },

      userAgentHash: {
        type: String,
        trim: true,
        maxlength: 64,
        select: false
      },

      assignedTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
        index: true
      },

      adminNotes: {
        type: String,
        trim: true,
        maxlength: 3000,
        default: ''
      },

      resolvedAt: {
        type: Date,
        default: null
      }
    },
    {
      timestamps: true
    }
  );

PublicInquirySchema.index({
  createdAt: -1
});

PublicInquirySchema.index({
  status: 1,
  createdAt: -1
});

PublicInquirySchema.index({
  smsConsent: 1,
  createdAt: -1
});

module.exports = mongoose.model(
  'PublicInquiry',
  PublicInquirySchema
);
