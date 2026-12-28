/**
 * When a photo preview can't be made in time: other photos fall back to the
 * original (browsers show it), HEIC says "not ready yet" (browsers can't).
 */

import { HttpException } from '@nestjs/common';
import { streamFile } from '../../src/modules/devices/file-stream';
import { RelayRequestError } from '../../src/modules/relay/agent-connection';

function setup(previewError: Error) {
  const openRead = jest.fn().mockRejectedValue(new RelayRequestError('NOT_FOUND', 'reached the original'));
  const relay = { get: () => ({ openPreview: jest.fn().mockRejectedValue(previewError), openRead }) } as any;
  const res = { setHeader: jest.fn(), status: jest.fn(), on: jest.fn() } as any;
  const run = (path: string) => streamFile({ res, relay, deviceId: 'd1', root: 'r1', path, preview: 1600 } as any);
  return { run, openRead, res };
}

it('answers 503 "preview unavailable" for a HEIC photo instead of sending the original', async () => {
  const { run, openRead, res } = setup(new RelayRequestError('TIMEOUT', 'Device did not respond in time'));
  const error = await run('Photos/IMG_1234.HEIC').catch((e) => e);
  expect(error).toBeInstanceOf(HttpException);
  expect(error.getStatus()).toBe(503);
  expect(error.getResponse()).toMatchObject({ code: 'PREVIEW_UNAVAILABLE' });
  expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '2');
  expect(openRead).not.toHaveBeenCalled();
});

it('still reports an offline computer for HEIC', async () => {
  const { run } = setup(new RelayRequestError('DEVICE_OFFLINE', 'Device is offline'));
  const error = await run('IMG_1.heic').catch((e) => e);
  expect(error.getStatus()).toBe(503);
  expect(error.getResponse()).toMatchObject({ code: 'DEVICE_OFFLINE' });
});

it('falls back to the original for photos the browser can show', async () => {
  const { run, openRead } = setup(new RelayRequestError('TIMEOUT', 'Device did not respond in time'));
  await run('Photos/beach.jpg').catch(() => {});
  expect(openRead).toHaveBeenCalledWith('r1', 'Photos/beach.jpg', undefined, expect.any(Object));
});

it('stops waiting for the computer when the client goes away', async () => {
  let closed: () => void = () => {};
  let signal: AbortSignal | undefined;
  const openPreview = jest.fn((_r: string, _p: string, _s: number, sig: AbortSignal) => {
    signal = sig;
    return new Promise((_resolve, reject) => sig.addEventListener('abort', () => reject(new RelayRequestError('CANCELLED', 'Request cancelled'))));
  });
  const openRead = jest.fn();
  const relay = { get: () => ({ openPreview, openRead }) } as any;
  const res = { setHeader: jest.fn(), status: jest.fn(), on: jest.fn((event: string, fn: () => void) => event === 'close' && (closed = fn)) } as any;
  const pending = streamFile({ res, relay, deviceId: 'd1', root: 'r1', path: 'IMG_9.HEIC', preview: 320 } as any);
  closed();
  await expect(pending).resolves.toBeUndefined();
  expect(signal?.aborted).toBe(true);
  expect(openRead).not.toHaveBeenCalled();
});

it('answers 404 for a thumbnail when the computer has thumbnails turned off (no original sent)', async () => {
  const openPreview = jest.fn();
  const openRead = jest.fn();
  const relay = { get: () => ({ capabilities: new Set(['preview', 'no-thumbnails']), openPreview, openRead }) } as any;
  const res = { setHeader: jest.fn(), status: jest.fn(), on: jest.fn() } as any;
  const error = await streamFile({ res, relay, deviceId: 'd1', root: 'r1', path: 'beach.jpg', preview: 320 } as any).catch((e) => e);
  expect(error.getStatus()).toBe(404);
  expect(error.getResponse()).toMatchObject({ code: 'THUMBNAILS_OFF' });
  expect(openPreview).not.toHaveBeenCalled();
  expect(openRead).not.toHaveBeenCalled();
});

describe('larger previews (4K TVs, high-density screens)', () => {
  const run = (capabilities: string[], preview: number) => {
    const openPreview = jest.fn().mockRejectedValue(new RelayRequestError('NOT_FOUND', 'stop here'));
    const relay = { get: () => ({ capabilities: new Set(capabilities), openPreview, openRead: jest.fn().mockRejectedValue(new RelayRequestError('NOT_FOUND', 'x')) }) } as any;
    const res = { setHeader: jest.fn(), status: jest.fn(), on: jest.fn() } as any;
    return streamFile({ res, relay, deviceId: 'd1', root: 'r1', path: 'beach.jpg', preview } as any).catch(() => openPreview.mock.calls[0]?.[2]);
  };

  it('asks a computer that makes them for 640 / 2560 px', async () => {
    expect(await run(['preview', 'hd-previews'], 640)).toBe(640);
    expect(await run(['preview', 'hd-previews'], 2560)).toBe(2560);
  });

  it('steps down to 320 / 1600 px for an older agent', async () => {
    expect(await run(['preview'], 640)).toBe(320);
    expect(await run(['preview'], 2560)).toBe(1600);
  });

  it('treats 640 px as a thumbnail when thumbnails are turned off', async () => {
    const openPreview = jest.fn();
    const relay = { get: () => ({ capabilities: new Set(['preview', 'no-thumbnails', 'hd-previews']), openPreview, openRead: jest.fn() }) } as any;
    const res = { setHeader: jest.fn(), status: jest.fn(), on: jest.fn() } as any;
    const error = await streamFile({ res, relay, deviceId: 'd1', root: 'r1', path: 'beach.jpg', preview: 640 } as any).catch((e) => e);
    expect(error.getResponse()).toMatchObject({ code: 'THUMBNAILS_OFF' });
    expect(openPreview).not.toHaveBeenCalled();
  });
});
