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

{
  const c = canvas(); pet(c, 8, 7); save('pixel/cat', c);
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
{
  const c = canvas();
  const { ink, fur, white, brown, pink } = colors;
  // A compact cream face and short ears match the quiet animal stickers.
  c.rect(10, 7, 12, 2, ink); c.rect(8, 9, 16, 3, ink);
  c.rect(7, 12, 18, 10, ink); c.rect(8, 22, 16, 3, ink);
  c.rect(10, 25, 12, 2, ink);
  c.rect(10, 9, 12, 3, fur); c.rect(9, 12, 14, 10, fur);
  c.rect(8, 14, 16, 7, fur); c.rect(10, 22, 12, 3, fur);
  for (const x of [4, 23]) {
    c.rect(x + 1, 10, 4, 2, ink); c.rect(x, 12, 6, 8, ink);
    c.rect(x + 1, 20, 4, 2, ink);
    c.rect(x + 1, 12, 4, 7, brown); c.rect(x + 2, 19, 2, 1, brown);
  }
  c.rect(11, 15, 2, 2, ink); c.rect(19, 15, 2, 2, ink);
  c.rect(12, 19, 8, 4, white);
  c.rect(14, 19, 4, 2, ink); c.rect(15, 21, 2, 1, ink);
  c.rect(9, 19, 2, 2, pink); c.rect(21, 19, 2, 2, pink);
  save('pixel/dog', c);
}
{
  const c = canvas();
  const { ink, brown, fur, pink } = colors;
  // Round ears, broad cheeks and a cream muzzle distinguish the bear.
  for (const x of [3, 21]) {
    c.rect(x + 2, 3, 4, 1, ink); c.rect(x + 1, 4, 6, 1, ink);
    c.rect(x, 5, 8, 4, ink); c.rect(x + 1, 9, 6, 1, ink);
    c.rect(x + 2, 10, 4, 1, ink);
    c.rect(x + 2, 4, 4, 1, brown); c.rect(x + 1, 5, 6, 4, brown);
    c.rect(x + 2, 6, 4, 3, fur);
  }
  c.rect(10, 7, 12, 1, ink); c.rect(7, 8, 18, 2, ink);
  c.rect(5, 10, 22, 3, ink); c.rect(4, 13, 24, 10, ink);
  c.rect(5, 23, 22, 3, ink); c.rect(7, 26, 18, 2, ink);
  c.rect(10, 28, 12, 1, ink);
  c.rect(10, 8, 12, 1, brown); c.rect(7, 10, 18, 3, brown);
  c.rect(6, 12, 20, 11, brown); c.rect(5, 14, 22, 8, brown);
  c.rect(7, 23, 18, 3, brown); c.rect(10, 26, 12, 2, brown);
  c.rect(10, 15, 2, 3, ink); c.rect(20, 15, 2, 3, ink);
  c.rect(11, 20, 10, 6, fur); c.rect(13, 19, 6, 8, fur);
  c.rect(14, 20, 4, 2, ink); c.rect(15, 22, 2, 2, ink);
  c.rect(13, 24, 2, 1, ink); c.rect(17, 24, 2, 1, ink);
  c.rect(8, 20, 2, 2, pink); c.rect(22, 20, 2, 2, pink);
  save('pixel/bear', c);
}
for (const kind of ['rabbit', 'fox', 'panda']) {
  const c = canvas();
  const fur = kind === 'fox' ? colors.red : colors.white;
  if (kind === 'rabbit') {
    c.rect(8, 1, 5, 11, colors.ink); c.rect(19, 1, 5, 11, colors.ink);
    c.rect(9, 2, 3, 9, fur); c.rect(20, 2, 3, 9, fur);
    c.rect(10, 3, 1, 6, colors.pink); c.rect(21, 3, 1, 6, colors.pink);
  } else if (kind === 'fox') {
    c.rect(6, 4, 7, 10, colors.ink); c.rect(19, 4, 7, 10, colors.ink);
    c.rect(7, 6, 4, 7, fur); c.rect(21, 6, 4, 7, fur);
    c.rect(8, 8, 2, 4, colors.pink); c.rect(22, 8, 2, 4, colors.pink);
  } else {
    c.rect(5, 6, 8, 8, colors.ink); c.rect(19, 6, 8, 8, colors.ink);
    c.rect(7, 8, 4, 5, kind === 'panda' ? colors.gray : fur); c.rect(21, 8, 4, 5, kind === 'panda' ? colors.gray : fur);
  }
  c.rect(6, 12, 20, 13, colors.ink); c.rect(8, 10, 16, 17, colors.ink);
  c.rect(7, 13, 18, 11, fur); c.rect(9, 11, 14, 15, fur);
  if (kind === 'panda') { c.rect(9, 15, 5, 6, colors.ink); c.rect(18, 15, 5, 6, colors.ink); }
  if (kind === 'fox') { c.rect(8, 20, 6, 4, colors.white); c.rect(18, 20, 6, 4, colors.white); }
  const eye = kind === 'panda' ? colors.white : colors.ink;
  c.rect(11, 16, 2, 3, eye); c.rect(19, 16, 2, 3, eye);
  c.rect(14, 21, 4, 2, colors.ink); c.rect(15, 23, 2, 1, colors.pink);
  c.rect(8, 21, 2, 2, colors.pink); c.rect(22, 21, 2, 2, colors.pink);
  c.rect(10, 27, 12, 3, colors.ink); c.rect(12, 27, 8, 2, fur);
  save(`pixel/${kind}`, c);
}
{
  const c = canvas();
  for (let y = 0; y < 10; y++) c.rect(15 - y, 4 + y, y * 2 + 2, 1, colors.ink);
  for (let y = 0; y < 8; y++) c.rect(15 - y, 6 + y, y * 2 + 2, 1, colors.red);
  c.rect(6, 14, 20, 15, colors.ink); c.rect(8, 14, 16, 13, colors.fur);
  c.rect(13, 20, 6, 9, colors.ink); c.rect(14, 21, 4, 7, colors.green);
  c.rect(9, 16, 4, 4, colors.white); c.rect(20, 16, 4, 4, colors.white);
  c.rect(4, 29, 24, 2, colors.green); save('pixel/house', c);
}
{
  const c = canvas();
  c.rect(15, 14, 2, 13, colors.dark); c.rect(9, 20, 6, 3, colors.green); c.rect(17, 23, 6, 3, colors.green);
  c.rect(12, 4, 8, 15, colors.pink); c.rect(8, 8, 16, 7, colors.pink); c.rect(13, 9, 6, 5, colors.yellow);
  c.rect(9, 27, 14, 3, colors.brown); save('pixel/flower', c);
}
{
  const c = canvas();
  const rows = ['0000111111110000','0011111111111100','0111111111000000','1111111100000000','1111111000000000','1111110000000000','1111110000000000','1111110000000000','1111111000000000','1111111100000000','0111111111000000','0011111111111100','0000111111110000'];
  rows.forEach((line, y) => [...line].forEach((bit, x) => { if (bit === '1') c.rect(x + 6, y + 9, 1, 1, colors.yellow); }));
  c.rect(23, 6, 1, 5, colors.pink); c.rect(21, 8, 5, 1, colors.pink); save('pixel/moon', c);
}
{
  const c = canvas();
  for (const [x, y, color] of [[7, 8, colors.yellow], [22, 18, colors.pink], [21, 4, colors.green]]) {
    c.rect(x, y - 4, 2, 10, color); c.rect(x - 4, y, 10, 2, color); c.rect(x - 2, y - 2, 6, 6, color);
  }
  save('pixel/stars', c);
}

{
  const c = canvas();
  c.rect(6, 12, 18, 13, colors.ink); c.rect(8, 14, 14, 9, colors.white);
  c.rect(8, 14, 14, 3, colors.brown); c.rect(24, 14, 5, 8, colors.ink); c.rect(24, 16, 3, 4, colors.fur);
  c.rect(4, 26, 24, 2, colors.ink); c.rect(6, 25, 20, 1, colors.brown);
  c.rect(11, 5, 2, 5, colors.gray); c.rect(18, 3, 2, 6, colors.gray);
  heart(c, 11, 17); save('pixel/coffee', c);
}
{
  const c = canvas();
  c.rect(4, 8, 24, 17, colors.ink); c.rect(6, 10, 20, 13, colors.fur);
  c.rect(3, 14, 4, 5, colors.transparent); c.rect(25, 14, 4, 5, colors.transparent);
  for (const y of [11, 15, 19]) c.rect(20, y, 1, 2, colors.brown);
  heart(c, 9, 13, colors.red); save('pixel/ticket', c);
}
{
  const c = canvas();
  c.rect(11, 6, 10, 5, colors.ink); c.rect(13, 7, 6, 3, colors.green);
  c.rect(4, 10, 24, 17, colors.ink); c.rect(6, 12, 20, 13, colors.green);
  c.rect(6, 15, 20, 6, colors.brown); c.rect(12, 13, 9, 11, colors.ink); c.rect(11, 15, 11, 7, colors.ink);
  c.rect(14, 15, 5, 7, colors.white); c.rect(13, 17, 7, 3, colors.white); c.rect(15, 17, 3, 3, colors.water);
  c.rect(7, 12, 3, 2, colors.yellow); save('pixel/camera', c);
}
{
  const c = canvas();
  c.rect(12, 3, 8, 6, colors.ink); c.rect(14, 5, 4, 3, colors.fur);
  c.rect(6, 8, 20, 20, colors.ink); c.rect(8, 10, 16, 16, colors.pink);
  c.rect(10, 10, 2, 16, colors.red); c.rect(20, 10, 2, 16, colors.red);
  c.rect(10, 28, 3, 2, colors.ink); c.rect(20, 28, 3, 2, colors.ink);
  c.rect(15, 12, 7, 5, colors.white); c.rect(16, 13, 5, 3, colors.yellow);
  c.rect(12, 20, 6, 4, colors.green); save('pixel/suitcase', c);
}
{
  const c = canvas();
  pet(c, 1, 8); pet(c, 15, 8);
  c.rect(9, 23, 14, 3, colors.ink); c.rect(10, 23, 12, 2, colors.fur);
  heart(c, 12, 21); heart(c, 12, 2); save('pixel/hug', c);
}
for (const kind of ['shy', 'sleepy', 'teary']) {
  const c = canvas();
  // Pointed ears, whiskers and small paws keep every mood in the cat family.
  c.rect(5, 3, 3, 2, colors.ink); c.rect(5, 5, 5, 2, colors.ink); c.rect(5, 7, 7, 7, colors.ink);
  c.rect(24, 3, 3, 2, colors.ink); c.rect(22, 5, 5, 2, colors.ink); c.rect(20, 7, 7, 7, colors.ink);
  c.rect(6, 5, 2, 7, colors.fur); c.rect(8, 7, 2, 6, colors.fur);
  c.rect(24, 5, 2, 7, colors.fur); c.rect(22, 7, 2, 6, colors.fur);
  c.rect(7, 7, 2, 5, colors.pink); c.rect(23, 7, 2, 5, colors.pink);
  c.rect(10, 8, 12, 2, colors.ink); c.rect(6, 10, 20, 3, colors.ink);
  c.rect(4, 13, 24, 10, colors.ink); c.rect(6, 23, 20, 3, colors.ink); c.rect(9, 26, 14, 1, colors.ink);
  c.rect(10, 10, 12, 3, colors.fur); c.rect(7, 12, 18, 12, colors.fur);
  c.rect(5, 14, 22, 8, colors.fur); c.rect(9, 24, 14, 2, colors.fur);
  c.rect(12, 19, 8, 5, colors.white); c.rect(15, 19, 2, 1, colors.pink);
  c.rect(14, 20, 1, 1, colors.ink); c.rect(17, 20, 1, 1, colors.ink);
  c.rect(1, 18, 4, 1, colors.brown); c.rect(27, 18, 4, 1, colors.brown);
  c.rect(2, 21, 3, 1, colors.brown); c.rect(27, 21, 3, 1, colors.brown);
  if (kind === 'sleepy') {
    for (const x of [9, 19]) { c.rect(x, 16, 4, 1, colors.ink); c.rect(x + 2, 15, 2, 1, colors.ink); }
    c.rect(7, 19, 3, 2, colors.pink); c.rect(22, 19, 3, 2, colors.pink);
    c.rect(14, 1, 5, 1, colors.gray); c.rect(17, 2, 1, 1, colors.gray); c.rect(16, 3, 1, 1, colors.gray); c.rect(14, 4, 5, 1, colors.gray);
  } else if (kind === 'shy') {
    c.rect(10, 14, 1, 1, colors.ink); c.rect(11, 15, 2, 1, colors.ink); c.rect(10, 16, 1, 1, colors.ink);
    c.rect(21, 14, 1, 1, colors.ink); c.rect(19, 15, 2, 1, colors.ink); c.rect(21, 16, 1, 1, colors.ink);
    c.rect(7, 18, 6, 3, colors.pink); c.rect(19, 18, 6, 3, colors.pink);
    heart(c, 12, 1, colors.pink);
  } else {
    c.rect(9, 12, 2, 1, colors.ink); c.rect(11, 11, 2, 1, colors.ink);
    c.rect(19, 11, 2, 1, colors.ink); c.rect(21, 12, 2, 1, colors.ink);
    c.rect(10, 15, 2, 3, colors.ink); c.rect(20, 15, 2, 3, colors.ink);
    c.rect(10, 15, 1, 1, colors.white); c.rect(20, 15, 1, 1, colors.white);
    c.rect(9, 18, 3, 4, colors.water); c.rect(20, 18, 3, 4, colors.water);
    c.rect(14, 21, 4, 1, colors.ink);
  }
  for (const x of kind === 'shy' ? [6, 20] : [9, 17]) {
    const y = kind === 'shy' ? 22 : 24;
    c.rect(x, y, 6, 5, colors.ink); c.rect(x + 1, y, 4, 4, colors.white);
    c.rect(x + 2, y + 2, 2, 1, colors.pink);
  }
  save(`pixel/${kind}`, c);
}

{
  const c = canvas();
  c.rect(14, 3, 3, 4, colors.yellow); c.rect(15, 7, 1, 5, colors.red);
  c.rect(7, 11, 18, 6, colors.ink); c.rect(8, 12, 16, 4, colors.white);
  c.rect(5, 16, 22, 11, colors.ink); c.rect(7, 17, 18, 8, colors.pink);
  c.rect(7, 17, 18, 3, colors.white); c.rect(9, 19, 2, 2, colors.white); c.rect(21, 19, 2, 2, colors.white);
  c.rect(11, 22, 2, 2, colors.red); c.rect(19, 22, 2, 2, colors.red);
  c.rect(3, 27, 26, 2, colors.brown); save('pixel/cake', c);
}
{
  const c = canvas();
  c.rect(7, 5, 7, 6, colors.ink); c.rect(18, 5, 7, 6, colors.ink); c.rect(14, 8, 4, 4, colors.ink);
  c.rect(9, 7, 4, 2, colors.pink); c.rect(19, 7, 4, 2, colors.pink);
  c.rect(5, 11, 22, 6, colors.ink); c.rect(7, 13, 18, 2, colors.red);
  c.rect(7, 17, 18, 12, colors.ink); c.rect(9, 17, 14, 10, colors.fur);
  c.rect(14, 12, 4, 15, colors.pink); save('pixel/gift', c);
}
{
  const c = canvas();
  for (const [x, y, fill] of [[4, 4, colors.pink], [18, 2, colors.yellow]]) {
    c.rect(x + 2, y, 6, 2, colors.ink); c.rect(x, y + 2, 10, 9, colors.ink); c.rect(x + 2, y + 11, 6, 2, colors.ink);
    c.rect(x + 2, y + 2, 6, 9, fill); c.rect(x + 1, y + 4, 8, 5, fill); c.rect(x + 3, y + 3, 2, 3, colors.white);
    c.rect(x + 4, y + 13, 2, 2, fill); c.rect(x + 4, y + 15, 1, 9, colors.gray);
  }
  c.rect(9, 26, 12, 1, colors.gray); c.rect(15, 26, 1, 4, colors.gray); save('pixel/balloon', c);
}
{
  const c = canvas();
  for (const [x, y, fill] of [[8, 8, colors.pink], [19, 9, colors.yellow], [14, 4, colors.red]]) {
    c.rect(x + 1, y, 4, 8, fill); c.rect(x - 1, y + 2, 8, 4, fill); c.rect(x + 1, y + 2, 4, 3, colors.white);
    c.rect(x + 2, y + 8, 1, 12, colors.dark);
  }
  c.rect(7, 18, 18, 3, colors.ink); c.rect(9, 21, 14, 3, colors.ink); c.rect(11, 24, 10, 3, colors.ink);
  c.rect(9, 19, 14, 2, colors.fur); c.rect(11, 21, 10, 3, colors.fur); c.rect(13, 24, 6, 3, colors.fur);
  c.rect(10, 26, 12, 2, colors.pink); c.rect(14, 28, 4, 2, colors.pink); save('pixel/bouquet', c);
}
{
  const c = canvas();
  c.rect(15, 7, 2, 14, colors.dark);
  c.rect(7, 9, 8, 5, colors.dark); c.rect(9, 10, 6, 3, colors.green);
  c.rect(17, 5, 8, 5, colors.dark); c.rect(17, 6, 6, 3, colors.green);
  c.rect(17, 13, 9, 5, colors.dark); c.rect(17, 14, 7, 3, colors.green);
  c.rect(7, 20, 18, 3, colors.ink); c.rect(9, 23, 14, 6, colors.ink);
  c.rect(9, 21, 14, 2, colors.brown); c.rect(11, 23, 10, 4, colors.red); save('pixel/plant', c);
}
{
  const c = canvas();
  for (const [x, y] of [[7, 5], [17, 5], [7, 15], [17, 15]]) {
    c.rect(x + 2, y, 5, 1, colors.dark); c.rect(x, y + 1, 9, 7, colors.dark); c.rect(x + 2, y + 8, 5, 1, colors.dark);
    c.rect(x + 2, y + 1, 5, 7, colors.green); c.rect(x + 1, y + 2, 7, 5, colors.green);
  }
  c.rect(15, 13, 2, 15, colors.dark); c.rect(17, 26, 5, 2, colors.dark); save('pixel/clover', c);
}
{
  const c = canvas();
  c.rect(4, 8, 24, 19, colors.ink); c.rect(6, 10, 20, 15, colors.white);
  for (let i = 0; i < 10; i++) { c.rect(6 + i, 10 + i, 1, 1, colors.brown); c.rect(25 - i, 10 + i, 1, 1, colors.brown); }
  for (let i = 0; i < 6; i++) { c.rect(6 + i, 24 - i, 1, 1, colors.fur); c.rect(25 - i, 24 - i, 1, 1, colors.fur); }
  heart(c, 12, 16); save('pixel/envelope', c);
}
{
  const c = canvas();
  c.rect(7, 6, 18, 23, colors.ink); c.rect(9, 8, 14, 19, colors.white);
  c.rect(11, 4, 10, 6, colors.ink); c.rect(13, 5, 6, 3, colors.brown);
  for (const y of [13, 20]) {
    c.rect(11, y + 1, 2, 2, colors.green); c.rect(13, y, 2, 2, colors.green); c.rect(15, y - 2, 2, 2, colors.green);
    c.rect(18, y, 3, 1, colors.brown); c.rect(18, y + 2, 3, 1, colors.brown);
  }
  save('pixel/checklist', c);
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
