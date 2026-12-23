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

export interface StreamFileOptions {
  res: Response;
  relay: RelayRegistry;
  deviceId: string;
  root: string;
  path: string;
  rangeHeader?: string;
  download?: boolean;
}

/**
 * @throws HttpException (416 invalid range, or mapped relay/device errors)
 */
export async function streamFile(options: StreamFileOptions): Promise<void> {
  const { res, relay, deviceId, root, path, rangeHeader, download } = options;

  const range = parseRangeHeader(rangeHeader);
  if (range === 'invalid') {
    throw new HttpException(
      { error: 'Invalid Range header', code: 'RANGE_NOT_SATISFIABLE' },
      HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE
    );
  }

  let opened;
  try {
    opened = await relay.get(deviceId).openRead(root, path, range);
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
