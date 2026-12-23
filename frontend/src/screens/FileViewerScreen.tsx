import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { fileService } from '../services/file.service';
import { errorCode, errorMessage } from '../services/api';
import { fileKind } from '../utils/fileKind';
import { useFileTransfer } from '../hooks/useFileTransfer';
import { MediaPlayer } from '../components/viewers/MediaPlayer';
import { ImageViewer } from '../components/viewers/ImageViewer';
import { TextViewer } from '../components/viewers/TextViewer';
import { PdfViewer } from '../components/viewers/PdfViewer';
import { DocxViewer } from '../components/viewers/DocxViewer';
import { FallbackViewer } from '../components/viewers/FallbackViewer';

/**
 * Opens any file from a device:
 * video/audio stream with seeking, images, PDFs, text/code and .docx are
 * previewed; everything else can be opened in another app or downloaded.
 *
 * Route params: { deviceId, root, path, name, size }
 */
const FileViewerScreen: React.FC<any> = ({ navigation, route }) => {
  const { deviceId, root, path, name, size = 0 } = route.params;
  const kind = fileKind(name);

  const [url, setUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const { download, openExternally, overlay } = useFileTransfer(deviceId);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setUrl(await fileService.getStreamUrl(deviceId, root, path));
    } catch (err) {
      setLoadError(
        errorCode(err) === 'DEVICE_OFFLINE'
          ? 'This computer is offline. Make sure it is on and the PCS agent is running.'
          : errorMessage(err, 'Could not open this file')
      );
    }
  }, [deviceId, root, path]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDownload = useCallback(() => download(root, path, size), [download, root, path, size]);
  const handleOpenExternally = useCallback(
    () => openExternally(root, path, size),
    [openExternally, root, path, size]
  );
  const handlePreviewError = useCallback((message: string) => setPreviewError(message), []);

  useEffect(() => {
    navigation.setOptions({
      title: name,
      headerRight: () => (
        <TouchableOpacity onPress={handleDownload} style={styles.headerAction} testID="viewer-download-button">
          <Text style={styles.headerActionText}>↓ Download</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, name, handleDownload]);

  const renderViewer = () => {
    if (!url) return null;

    if (previewError) {
      return (
        <FallbackViewer
          name={name}
          size={size}
          message={`${previewError}. You can open it in another app or download it.`}
          onOpenExternally={handleOpenExternally}
          onDownload={handleDownload}
        />
      );
    }

    const common = { url, name, size, onError: handlePreviewError, onOpenExternally: handleOpenExternally, onDownload: handleDownload };
    switch (kind) {
      case 'video':
      case 'audio':
        return <MediaPlayer url={url} kind={kind} onError={handlePreviewError} />;
      case 'image':
        return <ImageViewer url={url} onError={handlePreviewError} />;
      case 'text':
        return <TextViewer url={url} onError={handlePreviewError} />;
      case 'pdf':
        return <PdfViewer {...common} />;
      case 'docx':
        return <DocxViewer {...common} />;
      default:
        return (
          <FallbackViewer name={name} size={size} onOpenExternally={handleOpenExternally} onDownload={handleDownload} />
        );
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {loadError ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{loadError}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={load} testID="viewer-retry-button">
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : !url ? (
        <View style={styles.centered} testID="viewer-loading">
          <ActivityIndicator size="large" color="#1976d2" />
        </View>
      ) : (
        renderViewer()
      )}
      {overlay}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorText: {
    color: '#d32f2f',
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#1976d2',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#fff',
    fontWeight: '600',
  },
  headerAction: {
    paddingHorizontal: 16,
  },
  headerActionText: {
    color: '#1976d2',
    fontSize: 15,
    fontWeight: '600',
  },
});

export default FileViewerScreen;
