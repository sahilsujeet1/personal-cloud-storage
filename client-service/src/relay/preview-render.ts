/**
 * Making one JPEG preview (runs in a worker thread, see preview-worker.ts).
 * HEIC/HEIF (iPhone) photos are decoded in JavaScript, which would otherwise
 * block the agent while it streams videos and files.
 */

import { promises as fsp } from 'fs';
import * as path from 'path';

const HEIC = new Set(['heic', 'heif']);

export async function renderPreview(file: string, size: number): Promise<Buffer> {
  // Loaded on first use: the agent starts fast and works even if they are unavailable
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const sharp = require('sharp');
  let input: string | Buffer = file;
  if (HEIC.has(path.extname(file).slice(1).toLowerCase())) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const heicConvert = require('heic-convert');
    input = Buffer.from(await heicConvert({ buffer: await fsp.readFile(file), format: 'JPEG', quality: 0.92 }));
  }
  return await sharp(input, { failOn: 'none' })
    .rotate() // apply the camera's orientation
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: size <= 320 ? 72 : size <= 640 ? 76 : 84 })
    .toBuffer();
}
