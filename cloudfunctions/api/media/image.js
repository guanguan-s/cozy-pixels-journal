const { createHash } = require('node:crypto');
const MAX_BYTES = 512 * 1024;
const invalid = () => { throw Object.assign(Error('INVALID_JPEG'), { code: 'INVALID_INPUT' }); };

// Bounded marker/frame/scan validation only, not a pixel decoder. Preserve all
// original bytes (including metadata); a structural pass does not prove pixels decode.
function inspectJpeg(base64) {
  if (typeof base64 !== 'string' || !base64.length || base64.length > Math.ceil(MAX_BYTES / 3) * 4 || base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) invalid();
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length > MAX_BYTES || buffer.toString('base64') !== base64 || buffer.length < 4 || buffer[0] !== 255 || buffer[1] !== 216) invalid();
  let offset = 2, width = 0, height = 0, components, scans = 0, inScan = false, scanBytes = 0;
  while (offset < buffer.length) {
    if (inScan && buffer[offset] !== 255) { scanBytes++; offset++; continue; }
    if (buffer[offset++] !== 255) invalid();
    while (buffer[offset] === 255) offset++;
    if (offset >= buffer.length) invalid();
    const marker = buffer[offset++];
    if (inScan && (marker === 0 || (marker >= 208 && marker <= 215))) { scanBytes++; continue; }
    if (inScan) { if (!scanBytes) invalid(); inScan = false; }
    if (marker === 217) {
      if (!components || !scans || offset !== buffer.length) invalid();
      return { buffer, bytes: buffer.length, width, height, sha256: createHash('sha256').update(buffer).digest('hex') };
    }
    if (offset + 2 > buffer.length) invalid();
    const length = buffer.readUInt16BE(offset), end = offset + length;
    if (length < 2 || end > buffer.length) invalid();
    if ([192, 193, 194].includes(marker)) {
      if (components || length < 8 || buffer[offset + 2] !== 8) invalid();
      height = buffer.readUInt16BE(offset + 3); width = buffer.readUInt16BE(offset + 5);
      const count = buffer[offset + 7];
      if (!width || !height || width > 1600 || height > 1600 || ![1, 3].includes(count) || length !== 8 + count * 3) invalid();
      components = new Set();
      for (let i = 0; i < count; i++) {
        const at = offset + 8 + i * 3, id = buffer[at], sampling = buffer[at + 1];
        if (components.has(id) || !(sampling >> 4) || (sampling >> 4) > 4 || !(sampling & 15) || (sampling & 15) > 4 || buffer[at + 2] > 3) invalid();
        components.add(id);
      }
    } else if (marker === 218) {
      const count = buffer[offset + 2];
      if (!components || !count || count > components.size || length !== 6 + count * 2) invalid();
      const selected = new Set();
      for (let i = 0; i < count; i++) {
        const id = buffer[offset + 3 + i * 2];
        if (!components.has(id) || selected.has(id)) invalid();
        selected.add(id);
      }
      scans++; inScan = true; scanBytes = 0;
    } else if (!(marker >= 224 && marker <= 239) && ![196, 219, 221, 254].includes(marker)) invalid();
    else if ((marker === 221 && length !== 4) || ([196, 219].includes(marker) && length < 3)) invalid();
    offset = end;
  }
  invalid();
}
exports.inspectJpeg = inspectJpeg;
