// Extracts a zip archive into a folder, refusing anything that could write
// outside that folder. Replaces extract-zip, which has advisories for
// symbolic-link path traversal and arbitrary file writes with no fixed version.
//
// Refused: absolute paths, ".." segments, symbolic links and other special
// files, encrypted entries, and archives over the entry or size limits.

const fs = require('fs');
const path = require('path');
const yauzl = require('yauzl');

const DEFAULT_LIMITS = {
  maxEntries: 20000,
  maxTotalBytes: 4 * 1024 * 1024 * 1024 // 4 GiB uncompressed
};

const S_IFMT = 0o170000;
const S_IFREG = 0o100000;
const S_IFDIR = 0o040000;

const unsafe = message => Object.assign(new Error(message), { statusCode: 422, code: 'UNSAFE_ARCHIVE' });

// Unix file type stored in the upper bits of the external attributes, or 0
// when the archive was made on a system that does not record it.
const fileType = entry => ((entry.externalFileAttributes >>> 16) & S_IFMT);

const targetPath = (root, fileName) => {
  const name = fileName.replace(/\\/g, '/');
  if (!name || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.includes('\0')) {
    throw unsafe('Unsafe archive path');
  }
  if (name.split('/').some(part => part === '..')) throw unsafe('Unsafe archive path');
  const resolved = path.resolve(root, name);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw unsafe('Unsafe archive path');
  return resolved;
};

const safeExtractZip = (zipPath, { dir, ...limits } = {}) => new Promise((resolve, reject) => {
  if (!dir || !path.isAbsolute(dir)) return reject(new Error('An absolute target directory is required'));
  const { maxEntries, maxTotalBytes } = { ...DEFAULT_LIMITS, ...limits };
  const root = path.resolve(dir);

  yauzl.open(zipPath, { lazyEntries: true, validateEntrySizes: true, decodeStrings: true }, (openError, zip) => {
    if (openError) return reject(openError);
    let entries = 0;
    let total = 0;
    let settled = false;

    const finish = error => {
      if (settled) return;
      settled = true;
      try { zip.close(); } catch (_error) { /* already closed */ }
      if (error) reject(error); else resolve();
    };

    fs.promises.mkdir(root, { recursive: true, mode: 0o700 }).then(() => zip.readEntry(), finish);

    zip.on('error', finish);
    zip.on('end', () => finish());
    zip.on('entry', entry => {
      try {
        entries += 1;
        total += entry.uncompressedSize;
        if (entries > maxEntries || total > maxTotalBytes) throw unsafe('Archive limits exceeded');
        if (entry.generalPurposeBitFlag & 1) throw unsafe('Encrypted archives are not allowed');

        const type = fileType(entry);
        const isDir = entry.fileName.endsWith('/');
        if (type && type !== S_IFREG && type !== S_IFDIR) throw unsafe('Links and special files are not allowed');
        const destination = targetPath(root, entry.fileName);

        if (isDir || type === S_IFDIR) {
          fs.promises.mkdir(destination, { recursive: true, mode: 0o700 }).then(() => zip.readEntry(), finish);
          return;
        }

        fs.promises.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 }).then(() => {
          zip.openReadStream(entry, (streamError, stream) => {
            if (streamError) return finish(streamError);
            // "wx" refuses to follow or replace anything already at that path.
            const out = fs.createWriteStream(destination, { flags: 'wx', mode: 0o600 });
            stream.on('error', finish);
            out.on('error', finish);
            out.on('finish', () => { if (!settled) zip.readEntry(); });
            stream.pipe(out);
          });
        }, finish);
      } catch (error) {
        finish(error);
      }
    });
  });
});

module.exports = { safeExtractZip };
