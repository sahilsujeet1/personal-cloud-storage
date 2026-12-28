/**
 * Upload chunk size by file size: bigger files get bigger chunks (fewer requests through the
 * tunnel); 16 MiB only for agents that announce they take it.
 */

import { BIG_CHUNKS_CAPABILITY, chunkSizeFor } from '../../src/modules/uploads/uploads.service';

const MiB = 1024 * 1024;
const newAgent = new Set(['uploadStart', BIG_CHUNKS_CAPABILITY]);
const oldAgent = new Set(['uploadStart']);

it('uses 4 MiB chunks up to 64 MiB (photos, short videos)', () => {
  expect(chunkSizeFor(3 * MiB, newAgent)).toBe(4 * MiB);
  expect(chunkSizeFor(64 * MiB, newAgent)).toBe(4 * MiB);
});

it('uses 8 MiB up to 1 GiB and 16 MiB above', () => {
  expect(chunkSizeFor(65 * MiB, newAgent)).toBe(8 * MiB);
  expect(chunkSizeFor(1024 * MiB, newAgent)).toBe(8 * MiB);
  expect(chunkSizeFor(4096 * MiB, newAgent)).toBe(16 * MiB);
});

it('never asks an older agent for more than 8 MiB', () => {
  expect(chunkSizeFor(4096 * MiB, oldAgent)).toBe(8 * MiB);
  expect(chunkSizeFor(4096 * MiB)).toBe(8 * MiB);
});
