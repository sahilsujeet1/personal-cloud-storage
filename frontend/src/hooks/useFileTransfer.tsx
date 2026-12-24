import React, { useCallback, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { DownloadProgress } from '../components/DownloadProgress';
import { fileService, DownloadProgress as Progress } from '../services/file.service';
import { errorMessage } from '../services/api';

interface Transfer {
  name: string;
  progress: Progress;
}

/**
 * Download / "open in another app" with a progress overlay.
 * On web the browser handles transfers itself, so no overlay is shown there.
 */
export function useFileTransfer(deviceId = '') {
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(
    async (mode: 'download' | 'open', root: string, path: string, size = 0, url?: string) => {
      const name = path.split('/').pop() || 'file';
      const abort = new AbortController();
      abortRef.current = abort;
      const showProgress = Platform.OS !== 'web';
      if (showProgress) {
        setTransfer({ name, progress: { percent: 0, bytesDownloaded: 0, totalBytes: size } });
      }
      const onProgress = (progress: Progress) =>
        setTransfer((prev) => (prev ? { ...prev, progress } : prev));

      try {
        if (url) {
          // Already-signed URL (e.g. a file opened through a share link)
          if (mode === 'download') await fileService.downloadFromUrl(url, name, onProgress, abort.signal);
          else await fileService.openUrlExternally(url, name, onProgress, abort.signal);
        } else if (mode === 'download') {
          await fileService.download(deviceId, root, path, onProgress, abort.signal);
        } else {
          await fileService.openExternally(deviceId, root, path, onProgress, abort.signal);
        }
      } catch (err) {
        if (!abort.signal.aborted) {
          Alert.alert(mode === 'download' ? 'Download failed' : 'Could not open file', errorMessage(err, 'Please try again.'));
        }
      } finally {
        abortRef.current = null;
        setTransfer(null);
      }
    },
    [deviceId]
  );

  const overlay = transfer ? (
    <DownloadProgress
      visible
      fileName={transfer.name}
      percent={transfer.progress.percent}
      bytesDownloaded={transfer.progress.bytesDownloaded}
      totalBytes={transfer.progress.totalBytes}
      onCancel={() => abortRef.current?.abort()}
    />
  ) : null;

  return {
    download: (root: string, path: string, size?: number) => run('download', root, path, size),
    openExternally: (root: string, path: string, size?: number) => run('open', root, path, size),
    downloadUrl: (url: string, name: string, size?: number) => run('download', '', name, size, url),
    openUrl: (url: string, name: string, size?: number) => run('open', '', name, size, url),
    overlay,
  };
}
