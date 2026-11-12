import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Original, code-drawn pixel artwork. No third-party images or fonts.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let generatedCount = 0;
const colors = {
  ink: '#6b6752', fur: '#f5dfb2', white: '#fff8e9', brown: '#bc976e',
  pink: '#df9b8e', green: '#8da479', dark: '#527052', yellow: '#e2c578',
  red: '#c98d77', water: '#a3bfb0', gray: '#9ca58e', transparent: '#00000000',
};
function canvas(width = 32, height = 32) {
  const pixels = Array.from({ length: height }, () => Array(width).fill(colors.transparent));
  return {
    width, height, pixels,
    rect(x, y, w, h, color) {
      for (let row = Math.max(y, 0); row < Math.min(y + h, height); row++) {
        for (let col = Math.max(x, 0); col < Math.min(x + w, width); col++) pixels[row][col] = color;
      }
    },
  };
}
function pet(c, x, y, dog = false) {
  const { ink, fur, white, brown, pink } = colors;
  c.rect(x + 2, y + 3, 12, 10, ink);
  c.rect(x + 3, y + 4, 10, 8, dog ? brown : fur);
  if (dog) {
    c.rect(x + 1, y + 3, 3, 8, ink); c.rect(x + 12, y + 3, 3, 8, ink);
    c.rect(x + 2, y + 4, 2, 6, brown); c.rect(x + 12, y + 4, 2, 6, brown);
  } else {
    c.rect(x + 2, y, 4, 5, ink); c.rect(x + 10, y, 4, 5, ink);
    c.rect(x + 3, y + 1, 2, 4, pink); c.rect(x + 11, y + 1, 2, 4, pink);
  }
  c.rect(x + 5, y + 6, 1, 2, ink); c.rect(x + 10, y + 6, 1, 2, ink);
  c.rect(x + 6, y + 9, 4, 3, white); c.rect(x + 7, y + 9, 2, 1, ink);
  c.rect(x + 4, y + 9, 1, 1, pink); c.rect(x + 11, y + 9, 1, 1, pink);
  c.rect(x + 4, y + 13, 8, 4, ink); c.rect(x + 5, y + 13, 6, 3, dog ? brown : fur);
  c.rect(x + 3, y + 16, 4, 2, ink); c.rect(x + 9, y + 16, 4, 2, ink);
}
function heart(c, x, y, color = colors.pink) {
  for (const [dy, line] of ['01100110', '11111111', '11111111', '01111110', '00111100', '00011000'].entries()) {
    [...line].forEach((bit, dx) => { if (bit === '1') c.rect(x + dx, y + dy, 1, 1, color); });
  }
}
function tree(c, x, y) {
  c.rect(x + 4, y + 10, 3, 10, colors.brown);
  c.rect(x + 1, y + 3, 9, 11, colors.dark);
  c.rect(x + 3, y, 5, 17, colors.dark);
  c.rect(x + 2, y + 4, 7, 8, colors.green);
  c.rect(x + 4, y + 2, 3, 12, colors.green);
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function save(name, c, scale = 4) {
  const width = c.width * scale; const height = c.height * scale;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const hex = c.pixels[Math.floor(y / scale)][Math.floor(x / scale)].slice(1);
      const offset = y * (width * 4 + 1) + 1 + x * 4;
      raw[offset] = parseInt(hex.slice(0, 2), 16); raw[offset + 1] = parseInt(hex.slice(2, 4), 16);
      raw[offset + 2] = parseInt(hex.slice(4, 6), 16); raw[offset + 3] = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255;
    }
  }
  const out = resolve(root, 'miniprogram/assets', `${name}.png`);
  mkdirSync(dirname(out), { recursive: true });
  generatedCount++;
  writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

for (const dog of [false, true]) {
  const c = canvas(); pet(c, 8, 7, dog); save(`pixel/${dog ? 'dog' : 'cat'}`, c);
}
{
  const c = canvas(36, 32); pet(c, 1, 12); pet(c, 19, 12, true); heart(c, 14, 3); save('pixel/couple', c);
}
{
  const c = canvas();
  c.rect(5, 14, 22, 3, colors.ink); c.rect(7, 17, 18, 7, colors.ink); c.rect(9, 24, 14, 3, colors.ink);
  c.rect(7, 14, 18, 2, colors.red); c.rect(8, 17, 16, 6, colors.pink); c.rect(11, 25, 10, 1, colors.brown);
  c.rect(7, 12, 5, 2, colors.green); c.rect(16, 12, 5, 2, colors.yellow); c.rect(13, 14, 3, 2, colors.white);
  c.rect(2, 16, 4, 3, colors.ink); c.rect(26, 16, 4, 3, colors.ink);
  for (const x of [10, 16, 22]) { c.rect(x, 6, 1, 4, colors.brown); c.rect(x + 1, 4, 1, 2, colors.brown); }
  save('pixel/food', c);
}
{
  const c = canvas(); tree(c, 1, 2);
  c.rect(10, 20, 21, 10, colors.white);
  for (let y = 20; y < 30; y += 2) for (let x = 10; x < 31; x += 2) if (((x + y) / 2) % 2 === 0) c.rect(x, y, 2, 2, colors.pink);
  c.rect(18, 18, 8, 7, colors.brown); c.rect(20, 15, 4, 3, colors.ink); c.rect(21, 16, 2, 2, colors.yellow);
  c.rect(18, 20, 8, 1, colors.ink); c.rect(24, 3, 5, 5, colors.yellow);
  save('pixel/picnic', c);
}
{
  const c = canvas(); c.rect(6, 5, 21, 24, colors.ink); c.rect(8, 6, 18, 21, colors.white); c.rect(6, 5, 4, 24, colors.green);
  c.rect(12, 10, 11, 1, colors.brown); c.rect(12, 13, 8, 1, colors.brown); heart(c, 13, 17);
  save('pixel/diary', c);
}
{
  const c = canvas(16, 16); heart(c, 4, 5); save('pixel/heart', c, 8);
}
{
  const c = canvas();
  c.rect(8, 4, 16, 24, colors.ink); c.rect(4, 8, 24, 16, colors.ink);
  c.rect(8, 6, 16, 20, colors.yellow); c.rect(6, 8, 20, 16, colors.yellow);
  c.rect(10, 11, 3, 3, colors.ink); c.rect(19, 11, 3, 3, colors.ink);
  c.rect(8, 16, 4, 2, colors.pink); c.rect(20, 16, 4, 2, colors.pink);
  c.rect(12, 18, 2, 2, colors.ink); c.rect(18, 18, 2, 2, colors.ink); c.rect(14, 20, 4, 2, colors.ink);
  save('pixel/happy', c);
}
for (const active of [false, true]) {
  const ink = active ? '#42654f' : '#a3aa97';
  const fill = active ? '#d9e5cd' : '#f4f4eb';
  {
    const c = canvas(20, 20); c.rect(2, 4, 16, 14, ink); c.rect(3, 7, 14, 10, fill); c.rect(5, 2, 2, 4, ink); c.rect(13, 2, 2, 4, ink);
    for (const y of [9, 13]) for (const x of [5, 9, 13]) c.rect(x, y, 2, 2, ink);
    save(`tabs/calendar${active ? '-active' : ''}`, c);
  }
  {
    const c = canvas(20, 20); c.rect(4, 2, 12, 16, ink); c.rect(5, 3, 10, 12, fill); c.rect(7, 16, 6, 3, fill); heart(c, 6, 6, ink);
    save(`tabs/activities${active ? '-active' : ''}`, c);
  }
  {
    const c = canvas(20, 20);
    for (let y = 1; y < 9; y++) c.rect(9 - y, y + 1, y * 2 + 2, 1, ink);
    c.rect(3, 9, 14, 10, ink); c.rect(5, 9, 10, 8, fill); c.rect(8, 12, 4, 7, ink);
    save(`tabs/us${active ? '-active' : ''}`, c);
  }
}
console.log(`Generated ${generatedCount} original pixel PNG assets.`);
