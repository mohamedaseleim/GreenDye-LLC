const logger = require('../utils/logger');
const Media = require('../models/Media');
const mongoose = require('mongoose');
const AuditTrail = require('../models/AuditTrail');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { v4: uuidv4 } = require('uuid');

const ALLOWED_MEDIA_CATEGORIES = new Set([
  'course',
  'page',
  'certificate',
  'avatar',
  'general'
]);

const getMediaCategory = (value) => {
  const category = String(
    value || 'general'
  ).trim().toLowerCase();

  if (!ALLOWED_MEDIA_CATEGORIES.has(category)) {
    const error = new Error(
      'Invalid media category'
    );

    error.statusCode = 400;
    throw error;
  }

  return category;
};

const isPathInside = (parentPath, candidatePath) => {
  const relativePath = path.relative(
    path.resolve(parentPath),
    path.resolve(candidatePath)
  );

  return (
    relativePath !== '' &&
    !relativePath.startsWith('..') &&
    !path.isAbsolute(relativePath)
  );
};


// Configure multer storage
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const category = getMediaCategory(
        req.body.category
      );

      const uploadsRoot = path.resolve(
        __dirname,
        '..',
        'uploads'
      );

      const uploadPath = path.resolve(
        uploadsRoot,
        category
      );

      if (!isPathInside(uploadsRoot, uploadPath)) {
        const error = new Error(
          'Invalid media upload path'
        );

        error.statusCode = 400;
        return cb(error);
      }

      await fs.mkdir(uploadPath, {
        recursive: true
      });

      return cb(null, uploadPath);
    } catch (error) {
      return cb(error);
    }
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${uuidv4()}`;
    const ext = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${ext}`);
  }
});

// Allowed file types (extracted as constants for reuse)
const ALLOWED_IMAGE_TYPES = /^(jpeg|jpg|png|gif|webp)$/;
const ALLOWED_VIDEO_TYPES = /^(mp4|webm|ogg|avi|mov)$/;
const ALLOWED_DOC_TYPES = /^(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv)$/;

// File filter
const fileFilter = (req, file, cb) => {
  const extname = path.extname(file.originalname).toLowerCase().replace('.', '');
  
  // Check if file type is allowed
  if (
    ALLOWED_IMAGE_TYPES.test(extname) ||
    ALLOWED_VIDEO_TYPES.test(extname) ||
    ALLOWED_DOC_TYPES.test(extname)
  ) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only images, videos, and documents are allowed.'));
  }
};

// Multer upload configuration
const upload = multer({
  storage: storage,
  // Browsers send file names as UTF-8; multer's default (latin1) turned
  // Arabic names into mojibake.
  defParamCharset: 'utf8',
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  },
  fileFilter: fileFilter
});

// Helper to determine media type
const getMediaType = (mimetype) => {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype.startsWith('video/')) return 'video';
  if (mimetype.startsWith('application/') || mimetype.startsWith('text/')) return 'document';
  return 'other';
};

// @desc    Upload media file(s)
// @route   POST /api/admin/cms/media/upload
// @access  Private/Admin
exports.uploadMedia = async (req, res, next) => {
  const uploadedFiles = [];
  const createdMediaIds = [];
  
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No files uploaded'
      });
    }

    const uploadedMedia = [];

    for (const file of req.files) {
      uploadedFiles.push(file.path); // Track for cleanup on error
      
      const category = getMediaCategory(
        req.body.category
      );
      const mediaType = getMediaType(file.mimetype);
      
      // Validate MIME type matches file extension
      const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
      const isValidImage = mediaType === 'image' && ALLOWED_IMAGE_TYPES.test(ext);
      const isValidVideo = mediaType === 'video' && ALLOWED_VIDEO_TYPES.test(ext);
      const isValidDoc = mediaType === 'document' && ALLOWED_DOC_TYPES.test(ext);
      
      // Reject files that don't pass validation - no 'other' bypass allowed
      if (!isValidImage && !isValidVideo && !isValidDoc) {
        // Don't expose filename in error to prevent information disclosure
        throw new Error('File type mismatch: MIME type does not match file extension');
      }
      
      const mediaData = {
        filename: file.filename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        path: `/uploads/${category}/${file.filename}`,
        url: `${req.protocol}://${req.get('host')}/uploads/${category}/${file.filename}`,
        type: mediaType,
        category: category,
        uploadedBy: req.user.id,
        metadata: {
          format: ext
        }
      };

      const media = await Media.create(mediaData);
      createdMediaIds.push(media._id);
      uploadedMedia.push(media);

      // Audit log
      await AuditTrail.create({
        user: req.user.id,
        action: 'upload',
        resourceType: 'Media',
        resourceId: media._id,
        details: `Uploaded media: ${media.originalName}`,
        ipAddress: req.ip
      });
    }

    res.status(201).json({
      success: true,
      message: 'Media uploaded successfully',
      count: uploadedMedia.length,
      data: uploadedMedia
    });
  } catch (error) {
    // Clean up uploaded files on error
    for (const filePath of uploadedFiles) {
      try {
        await fs.unlink(filePath);
      } catch (cleanupError) {
        // Log cleanup errors but don't throw - we want to report the original error
        // Don't log full path to avoid potential information disclosure
        // eslint-disable-next-line no-console
        logger.warn('admin.media.cleanup.failed',{message:cleanupError.message});
      }
    }
    if (createdMediaIds.length > 0) {
      try {
        await Media.deleteMany({
          _id: {
            $in: createdMediaIds
          }
        });

        await AuditTrail.deleteMany({
          resourceType: 'Media',
          resourceId: {
            $in: createdMediaIds
          },
          action: 'upload'
        });
      } catch (rollbackError) {
        logger.warn(
          'admin.media.rollback.failed',
          {
            message: rollbackError.message
          }
        );
      }
    }

    next(error);
  }
};

// Export multer upload middleware
// @route GET /api/admin/cms/media/:id/download
// Lets an administrator open any file of the library (only page images are
// public). The file is looked up from the record, never from the request.
exports.downloadMedia = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) return res.status(404).json({ success: false, message: 'Media not found' });
    const media = await Media.findById(req.params.id).lean();
    if (!media) return res.status(404).json({ success: false, message: 'Media not found' });
    // The stored path says where the file was written; the category can be
    // edited later without moving the file.
    const root = path.resolve(__dirname, '..', 'uploads');
    const stored = String(media.path || '').replace(/^\/+uploads\/+/, '');
    const file = path.resolve(root, stored || path.join(String(media.category || ''), path.basename(String(media.filename || ''))));
    if (!file.startsWith(`${root}${path.sep}`)) return res.status(404).json({ success: false, message: 'Media not found' });
    try {
      await fs.access(file);
    } catch (error) {
      return res.status(404).json({ success: false, message: 'The file of this media item is missing on the server' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.download(file, media.originalName || media.filename);
  } catch (error) {
    return next(error);
  }
};

exports.upload = upload;
