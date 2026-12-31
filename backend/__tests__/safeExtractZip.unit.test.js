const fs = require('fs');
const os = require('os');
const path = require('path');
const { safeExtractZip } = require('../utils/safeExtractZip');

// A minimal "stored" (uncompressed) zip writer, so the tests can build
// archives that ordinary tools refuse to make (".." paths, symbolic links).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const buildZip = entries => {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data = '', mode = 0o100644 } of entries) {
    const nameBuf = Buffer.from(name);
    const body = Buffer.from(data);
    const crc = crc32(body);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made on Unix
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(body.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
};

describe('safeExtractZip', () => {
  let work;
  beforeEach(() => { work = fs.mkdtempSync(path.join(os.tmpdir(), 'safe-zip-')); });
  afterEach(() => fs.rmSync(work, { recursive: true, force: true }));

  const writeZip = entries => {
    const file = path.join(work, 'archive.zip');
    fs.writeFileSync(file, buildZip(entries));
    return file;
  };

  it('extracts ordinary files and folders', async () => {
    const zip = writeZip([
      { name: 'dump/', mode: 0o040755 },
      { name: 'dump/greendye/users.bson', data: 'users' },
      { name: 'metadata.json', data: '{"ok":true}' }
    ]);
    const dir = path.join(work, 'out');
    await safeExtractZip(zip, { dir });
    expect(fs.readFileSync(path.join(dir, 'dump/greendye/users.bson'), 'utf8')).toBe('users');
    expect(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8')).toBe('{"ok":true}');
  });

  it('refuses a path that climbs out of the folder', async () => {
    const zip = writeZip([{ name: '../escaped.txt', data: 'x' }]);
    const dir = path.join(work, 'out');
    await expect(safeExtractZip(zip, { dir })).rejects.toThrow();
    expect(fs.existsSync(path.join(work, 'escaped.txt'))).toBe(false);
  });

  it('refuses symbolic links', async () => {
    const zip = writeZip([{ name: 'link', data: '/etc/passwd', mode: 0o120777 }]);
    const dir = path.join(work, 'out');
    await expect(safeExtractZip(zip, { dir })).rejects.toThrow('Links and special files are not allowed');
    expect(fs.existsSync(path.join(dir, 'link'))).toBe(false);
  });

  it('refuses archives over the entry limit', async () => {
    const zip = writeZip([{ name: 'a.txt', data: 'a' }, { name: 'b.txt', data: 'b' }]);
    await expect(safeExtractZip(zip, { dir: path.join(work, 'out'), maxEntries: 1 }))
      .rejects.toThrow('Archive limits exceeded');
  });

  it('requires an absolute target folder', async () => {
    const zip = writeZip([{ name: 'a.txt', data: 'a' }]);
    await expect(safeExtractZip(zip, { dir: 'relative/out' })).rejects.toThrow('absolute');
  });
});
