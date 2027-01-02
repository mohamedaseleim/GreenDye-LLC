// Evidence attached to sanctions screenings (a screenshot or PDF of the
// search result). Kept outside the public folders, readable only by the
// server, and served to administrators through the API.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeFileName } = require('./networkApplication');

// Always absolute: res.sendFile refuses a relative path.
const storageDir = () => path.resolve(
  process.env.SCREENING_EVIDENCE_DIR
  || path.join(__dirname, '../private_uploads/sanctions-screenings')
);

const filePath = storageKey => {
  if (!/^[a-f0-9]{24}-[a-f0-9-]{36}$/.test(String(storageKey || ''))) {
    throw new Error('Invalid storage key');
  }
  return path.join(storageDir(), storageKey);
};

// Writes the file and returns what the screening record keeps about it.
const storeFile = (screeningId, file) => {
  fs.mkdirSync(storageDir(), { recursive: true, mode: 0o700 });
  const storageKey = `${screeningId}-${crypto.randomUUID()}`;
  const target = filePath(storageKey);
  fs.writeFileSync(target, file.buffer, { mode: 0o600, flag: 'wx' });
  return {
    target,
    evidence: {
      storageKey,
      originalName: safeFileName(file.originalname),
      mimeType: file.mimetype,
      size: file.size,
      sha256: crypto.createHash('sha256').update(file.buffer).digest('hex')
    }
  };
};

const removeFile = target => {
  try {
    fs.unlinkSync(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

module.exports = { filePath, removeFile, storageDir, storeFile };
