/**
 * HTTP Range header parsing (RFC 9110 §14.1.2, single range only)
 */

import { parseRangeHeader } from '../../src/modules/devices/http-range';

describe('parseRangeHeader', () => {
  it('returns undefined when there is no header', () => {
    expect(parseRangeHeader(undefined)).toBeUndefined();
  });

  it('parses a closed range', () => {
    expect(parseRangeHeader('bytes=0-499')).toEqual({ start: 0, end: 499 });
  });

  it('parses an open-ended range', () => {
    expect(parseRangeHeader('bytes=500-')).toEqual({ start: 500 });
  });

  it('parses a suffix range', () => {
    expect(parseRangeHeader('bytes=-200')).toEqual({ suffix: 200 });
  });

  it.each(['bytes=abc', 'items=0-1', 'bytes=5-2', 'bytes=-', 'bytes=-0'])(
    'rejects invalid range %s',
    (header) => {
      expect(parseRangeHeader(header)).toBe('invalid');
    }
  );

  it('ignores multi-range requests and serves the whole file', () => {
    expect(parseRangeHeader('bytes=0-1,5-6')).toBeUndefined();
  });
});
