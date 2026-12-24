import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('web/public/icons');
fs.mkdirSync(outDir, { recursive: true });

const art = (rounded = true, safe = false) => `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#178A67"/>
        <stop offset="0.55" stop-color="#0F644C"/>
        <stop offset="1" stop-color="#0A4536"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="${rounded ? 118 : 0}" fill="url(#bg)"/>
    <g ${safe ? 'transform="translate(256 256) scale(0.78) translate(-256 -256)"' : ''}>
      <circle cx="392" cy="396" r="112" fill="#F28C4B"/>
      <circle cx="392" cy="396" r="70" fill="#FBD5B5" opacity="0.28"/>
      <circle cx="250" cy="250" r="150" fill="#F8F6EF"/>
      <circle cx="250" cy="250" r="118" fill="none" stroke="#CFE8DB" stroke-width="12"/>
      <path d="M254 314 C 254 246, 288 192, 344 164 C 356 232, 326 296, 254 314 Z" fill="#147D5D"/>
      <path d="M254 314 C 234 270, 198 242, 158 234 C 166 282, 200 310, 254 314 Z" fill="#45B88B"/>
      <path d="M248 320 C 262 278, 286 238, 324 198" stroke="#F8F6EF" stroke-width="11" fill="none" stroke-linecap="round"/>
    </g>
  </svg>`;

const iconSvg = art(true, false);
const maskableSvg = art(false, true);

fs.writeFileSync(path.join(outDir, 'icon.svg'), iconSvg);
fs.writeFileSync(path.join(outDir, 'maskable.svg'), maskableSvg);

const jobs = [
  ['icon-192.png', iconSvg, 192],
  ['icon-512.png', iconSvg, 512],
  ['maskable-512.png', maskableSvg, 512],
  ['apple-touch-icon.png', art(false, false), 180],
  ['favicon-32.png', iconSvg, 32],
];

for (const [name, svg, size] of jobs) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path.join(outDir, name));
  console.log(`gerado ${name} (${size}x${size})`);
}
