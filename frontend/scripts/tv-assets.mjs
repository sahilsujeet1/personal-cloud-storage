/**
 * Renders the Android TV launcher artwork from assets/logo.svg:
 *   assets/tv-banner.png  320×180 (Android TV home-screen banner)
 *   assets/tv-icon.png    512×512 (TV launcher icon)
 * Run after changing the logo: node scripts/tv-assets.mjs
 */

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const logo = fs.readFileSync(path.join(assets, 'logo.svg'));

// Banner: brand gradient, the logo's cloud on the left, "PCS" on the right
const banner = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3b82f6"/>
      <stop offset="1" stop-color="#1d4ed8"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" fill="url(#bg)"/>
  <g transform="translate(18 26) scale(0.125)" fill="#ffffff">
    <circle cx="392" cy="548" r="132"/>
    <circle cx="560" cy="460" r="176"/>
    <circle cx="704" cy="560" r="120"/>
    <rect x="260" y="548" width="564" height="152" rx="76"/>
    <rect x="372" y="588" width="280" height="64" rx="32" fill="#2563eb"/>
    <circle cx="612" cy="620" r="14"/>
    <rect x="404" y="612" width="132" height="16" rx="8" fill="#93c5fd"/>
  </g>
  <text x="152" y="104" font-family="Segoe UI, Roboto, Arial, sans-serif" font-size="56" font-weight="700" fill="#ffffff">PCS</text>
  <text x="154" y="130" font-family="Segoe UI, Roboto, Arial, sans-serif" font-size="15" fill="#dbeafe">Personal Cloud Storage</text>
</svg>`);

await sharp(banner).png().toFile(path.join(assets, 'tv-banner.png'));
await sharp(logo).resize(512, 512).png().toFile(path.join(assets, 'tv-icon.png'));
console.log('Wrote assets/tv-banner.png (320x180) and assets/tv-icon.png (512x512)');
