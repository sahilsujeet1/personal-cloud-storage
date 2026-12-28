/**
 * Worker thread that makes previews, so photo conversion never pauses the agent's
 * main thread (which streams videos and files). Messages: { id, file, size } in,
 * { id, data } or { id, error } out.
 */

import { parentPort } from 'worker_threads';
import { renderPreview } from './preview-render';

parentPort?.on('message', async ({ id, file, size }: { id: number; file: string; size: number }) => {
  try {
    const data = await renderPreview(file, size);
    const copy = new Uint8Array(data); // transferable, independent of Node's buffer pool
    parentPort!.postMessage({ id, data: copy }, [copy.buffer]);
  } catch (error) {
    parentPort!.postMessage({ id, error: (error as Error).message || 'This image could not be read' });
  }
});
