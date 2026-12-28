/**
 * Single-range HTTP Range header parsing.
 * Multi-range requests are answered with the full body (allowed by RFC 9110).
 */

import { ByteRange } from '../relay/relay.protocol';

export function parseRangeHeader(header: string | undefined): ByteRange | 'invalid' | undefined {
  if (!header) return undefined;

  const match = /^bytes=(.+)$/.exec(header.trim());
  if (!match) return 'invalid';
  if (match[1].includes(',')) return undefined;

  const [rawStart, rawEnd] = match[1].split('-').map((part) => part.trim());
  const isInt = (value: string) => /^\d+$/.test(value);

  if (rawStart === '') {
    if (!isInt(rawEnd) || Number(rawEnd) === 0) return 'invalid';
    return { suffix: Number(rawEnd) };
  }

  if (!isInt(rawStart)) return 'invalid';
  const start = Number(rawStart);

  if (rawEnd === '' || rawEnd === undefined) return { start };
  if (!isInt(rawEnd) || Number(rawEnd) < start) return 'invalid';
  return { start, end: Number(rawEnd) };
}
