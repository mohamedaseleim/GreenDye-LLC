// Files uploaded with "Join our network" applications (CVs and
// certificates). They are kept outside the public folders, readable only
// by the server, and served to administrators through the API.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeFileName } = require('./networkApplication');

const storageDir = () =>
  process.env.NETWORK_APPLICATION_UPLOAD_DIR
  || path.join(__dirname, '../private_uploads/network-applications');

const ensureStorageDir = () => {
  fs.mkdirSync(storageDir(), { recursive: true, mode: 0o700 });
};

const filePath = storageKey => {
  if (!/^[a-f0-9]{24}-[a-f0-9-]{36}$/.test(String(storageKey || ''))) {
    throw new Error('Invalid storage key');
  }
  return path.join(storageDir(), storageKey);
};

// Writes one uploaded file and returns what the database keeps about it.
// written collects the paths, so the caller can remove them if saving the
// application fails.
const storeFile = (applicationId, file, written) => {
  ensureStorageDir();
  const storageKey = `${applicationId}-${crypto.randomUUID()}`;
  const target = filePath(storageKey);
  fs.writeFileSync(target, file.buffer, { mode: 0o600, flag: 'wx' });
  written.push(target);
  return {
    storageKey,
    originalName: safeFileName(file.originalname),
    mimeType: file.mimetype,
    size: file.size,
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex')
  };
};

const removePaths = paths => {
  for (const item of paths) {
    try {
      fs.unlinkSync(item);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
};

// Removes every stored file of an application loaded with its storage keys.
const removeApplicationFiles = application => {
  const files = [application.cv, ...(application.certificates || [])].filter(Boolean);
  removePaths(files.filter(file => file.storageKey).map(file => filePath(file.storageKey)));
};

module.exports = {
  ensureStorageDir,
  filePath,
  removeApplicationFiles,
  removePaths,
  storageDir,
  storeFile
};
