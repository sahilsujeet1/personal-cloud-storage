/**
 * Streams one file from a device's agent into an HTTP response.
 * Shared by the authenticated content endpoint and signed stream links.
 *
 * Range requests are passed through to the agent, which is what makes video
 * and audio seekable: the browser asks for byte ranges as the user scrubs.
 */

import { HttpException, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { RelayRegistry } from '../relay/relay.registry';
import { toHttpException } from './device-errors';
import { parseRangeHeader } from './http-range';
import { contentTypeFor } from './mime';

// Types a browser could execute as a page on the API origin
const SCRIPTABLE_EXTENSIONS = new Set(['html', 'htm', 'xhtml', 'svg', 'xml', 'mht', 'mhtml']);

function isScriptable(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 && SCRIPTABLE_EXTENSIONS.has(fileName.slice(dot + 1).toLowerCase());
}

/** Preview sizes the agent makes: tiles 320 / 640 (high-density screens), viewer 1600 / 2560 (large screens). */
export const PREVIEW_SIZES = [320, 640, 1600, 2560];
const MAX_TILE_SIZE = 640;
/** Agents without the hd-previews capability make only these; larger requests step down. */
const BASIC_SIZE: Record<number, number> = { 640: 320, 2560: 1600 };
const PREVIEWABLE = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'tif', 'tiff', 'avif', 'heic', 'heif']);

export function canPreview(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 && PREVIEWABLE.has(fileName.slice(dot + 1).toLowerCase());
}

export interface StreamFileOptions {
  res: Response;
  relay: RelayRegistry;
  deviceId: string;
  root: string;
  path: string;
  rangeHeader?: string;
  download?: boolean;
  preview?: number; // a JPEG preview of this size instead of the original (photos)
}

/**
 * @throws HttpException (416 invalid range, or mapped relay/device errors)
 */
export async function streamFile(options: StreamFileOptions): Promise<void> {
  const { res, relay, deviceId, root, path, rangeHeader, download, preview } = options;
  // The client went away (scrolled past a thumbnail, opened another file, seeked a video):
  // stop waiting for the computer and let it drop the work
  const gone = new AbortController();
  res.on?.('close', () => gone.abort());

  if (preview && !download && PREVIEW_SIZES.includes(preview) && canPreview(path)) {
    // Thumbnails turned off on the computer: don't send the full original for a tile
    let thumbnailsOff = false;
    let size = preview;
    try {
      const capabilities = relay.get(deviceId).capabilities;
      thumbnailsOff = !!capabilities?.has('no-thumbnails');
      if (!capabilities?.has('hd-previews')) size = BASIC_SIZE[preview] ?? preview;
    } catch {
      // offline: reported below
    }
    if (preview <= MAX_TILE_SIZE && thumbnailsOff) {
      throw new HttpException({ error: 'Thumbnails are turned off on this computer', code: 'THUMBNAILS_OFF' }, HttpStatus.NOT_FOUND);
    }
    try {
      const { meta, stream } = await relay.get(deviceId).openPreview(root, path, size, gone.signal);
      res.status(HttpStatus.OK);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(meta.totalSize));
      res.setHeader('Last-Modified', new Date(meta.modifiedAt).toUTCString());
      // Previews only change with the file: let the browser keep them (the URL is user-specific)
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(meta.name)}`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.on('close', () => stream.destroy());
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    } catch (error) {
      if (gone.signal.aborted) return; // nobody is waiting any more
      // Browsers (except Safari) and Android can't show an original HEIC, so sending it
      // would look like "format not supported": say the preview isn't ready (the app
      // tries again) unless the computer is unreachable
      if (/\.(heic|heif)$/i.test(path)) {
        const code = (error as { code?: string }).code;
        if (code === 'DEVICE_OFFLINE' || code === 'NOT_FOUND' || code === 'FORBIDDEN_PATH' || code === 'STORAGE_LOCKED') throw toHttpException(error);
        res.setHeader('Retry-After', '2');
        throw new HttpException(
          { error: 'The photo preview is still being prepared. Try again in a moment.', code: 'PREVIEW_UNAVAILABLE' },
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }
      // Other photos: agent too old, or the image can't be decoded — the original works in the browser
    }
  }

  const range = parseRangeHeader(rangeHeader);
  if (range === 'invalid') {
    throw new HttpException(
      { error: 'Invalid Range header', code: 'RANGE_NOT_SATISFIABLE' },
      HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE
    );
  }

  let opened;
  try {
    opened = await relay.get(deviceId).openRead(root, path, range, gone.signal);
  } catch (error) {
    throw toHttpException(error);
  }

  const { meta, stream } = opened;
  const length = Math.max(0, meta.end - meta.start + 1);

  res.status(range ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK);
  res.setHeader('Content-Type', contentTypeFor(meta.name));
  res.setHeader('Content-Length', String(length));
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Last-Modified', new Date(meta.modifiedAt).toUTCString());
  res.setHeader('Cache-Control', 'private, max-age=300');
  // Never cached by a CDN in front of the API (e.g. Cloudflare caches .mp4/.jpg by extension)
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader(
    'Content-Disposition',
    `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(meta.name)}`
  );
  // User files are untrusted content served from the API origin
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isScriptable(meta.name)) {
    // HTML/SVG/XML could run scripts; sandbox them. (Not applied to other types:
    // sandboxing breaks the browser's built-in PDF viewer.)
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
  }
  if (range) {
    res.setHeader('Content-Range', `bytes ${meta.start}-${meta.end}/${meta.totalSize}`);
  }

  res.on('close', () => stream.destroy()); // client went away (e.g. video seek) → cancel on the agent
  stream.on('error', () => res.destroy()); // agent failed mid-stream → abort response
  stream.pipe(res);
}
