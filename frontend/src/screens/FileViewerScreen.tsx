import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fileService, previewSize, withPreview } from '../services/file.service';
import { sharingService } from '../services/sharing.service';
import { errorCode, errorMessage } from '../services/api';
import { fileKind, FileKind } from '../utils/fileKind';
import { formatFileSize } from '../utils/format';
import { showsHeicNatively } from '../utils/heicSupport';
import { useFileTransfer } from '../hooks/useFileTransfer';
import { MediaPlayer } from '../components/viewers/MediaPlayer';
import { MAX_ZOOM, MIN_ZOOM, prefetchImage, ZoomableImage } from '../components/viewers/ZoomableImage';
import { TextViewer } from '../components/viewers/TextViewer';
import { PdfViewer } from '../components/viewers/PdfViewer';
import { DocxViewer } from '../components/viewers/DocxViewer';
import { FallbackViewer } from '../components/viewers/FallbackViewer';
import { colors, radius, spacing } from '../theme';
import { isTV, tvFocus, useTVRemote } from '../tv';

interface ViewerFile {
  name: string;
  size: number;
  // set when opened from a share link
  shareIndex?: number;
  sharePath?: string;
}

// Kinds whose content scrolls or captures pointer input; they use buttons/keys instead of swipes
const NO_SWIPE: FileKind[] = ['text', 'docx', 'pdf'];
const ZOOMABLE: FileKind[] = ['image', 'text', 'docx'];
const ZOOM_STEP = 1.25;
const SWIPE_DISTANCE = 80;
const SWIPE_VELOCITY = 600;
const NEIGHBOUR_PRELOAD_DELAY_MS = 1200;
const HEIC_RETRIES = 4; // previews of iPhone photos: tries after the first (2, 4, 6, 8 s apart)
const HEIC_RETRY_MS = 2_000;

/**
 * Full-screen viewer for any file, with previous/next navigation
 * (side buttons, swipe, ←/→ keys) and zoom (pinch, double-tap, wheel, +/− buttons/keys).
 *
 * Route params: { deviceId, root, folder, files: [{name,size}], index }
 *   or, from a share link: { share: {token, allowDownload}, files: [{name,size,shareIndex,sharePath}], index }
 * (legacy single-file params { deviceId, root, path, name, size } are also accepted)
 */
const FileViewerScreen: React.FC<any> = ({ navigation, route }) => {
  const params = route.params;
  const share: { token: string; allowDownload: boolean } | undefined = params.share;
  const canDownload = !share || share.allowDownload;
  const deviceId: string = params.deviceId;
  const root: string = params.root;
  const folder: string = params.folder ?? String(params.path || '').split('/').slice(0, -1).join('/');
  const files: ViewerFile[] = params.files ?? [{ name: params.name, size: params.size ?? 0 }];

  const [index, setIndex] = useState<number>(Math.min(Math.max(params.index ?? 0, 0), files.length - 1));
  const file = files[index];
  const path = folder ? `${folder}/${file.name}` : file.name;
  const kind = fileKind(file.name);
  const viewerPreview = previewSize('viewer', useWindowDimensions().width); // 2560 px on 4K TVs and large screens
  // Browser tab: the file's name
  useEffect(() => {
    navigation.setOptions?.({ tabTitle: file.name } as any);
  }, [navigation, file.name]);
  const hasPrev = index > 0;
  const hasNext = index < files.length - 1;

  // Link, viewer error and HEIC retries belong to one file: right after moving to another
  // file the previous file's values must not be used (a stale image failing to load used
  // to mark the new photo as "cannot be displayed")
  const [link, setLink] = useState<{ path: string; url: string } | null>(null);
  const url = link?.path === path ? link.url : null;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewerError, setViewerError] = useState<{ path: string; message: string } | null>(null);
  const previewError = viewerError?.path === path ? viewerError.message : null;
  const [heicRetry, setHeicRetry] = useState<{ path: string; attempt: number; waiting: boolean } | null>(null);
  const retry = heicRetry?.path === path ? heicRetry : null;
  const [zoom, setZoom] = useState(1);
  const { download, openExternally, downloadUrl, openUrl, overlay } = useFileTransfer(deviceId);
  const insets = useSafeAreaInsets();
  const swipeX = useRef(new Animated.Value(0)).current;

  const resolveUrl = useCallback(
    (target: ViewerFile, targetPath: string) =>
      share
        ? sharingService.getLink(share.token, target.shareIndex ?? 0, target.sharePath ?? '')
        : fileService.getStreamUrl(deviceId, root, targetPath),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [share?.token, deviceId, root]
  );

  const load = useCallback(async () => {
    setLoadError(null);
    setLink(null);
    try {
      const resolved = await resolveUrl(file, path);
      setLink({ path, url: resolved });
    } catch (err) {
      setLoadError(
        errorCode(err) === 'DEVICE_OFFLINE'
          ? 'This computer is offline. Make sure it is on and the PCS agent is running.'
          : errorMessage(err, 'Could not open this file')
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveUrl, path, index]);

  // New file: reset zoom/errors and fetch its link
  useEffect(() => {
    setViewerError(null);
    setHeicRetry(null);
    setZoom(1);
    swipeX.setValue(0);
    load();
  }, [load, swipeX]);

  // Pre-load the neighbouring photos' previews (not originals, and not videos), after a
  // moment so the current file gets the connection first
  useEffect(() => {
    if (kind === 'video' || kind === 'audio') return undefined; // the stream needs the connection
    const timer = setTimeout(() => {
      for (const neighbour of [files[index + 1], files[index - 1]]) {
        if (!neighbour || fileKind(neighbour.name) !== 'image') continue;
        const neighbourPath = folder ? `${folder}/${neighbour.name}` : neighbour.name;
        resolveUrl(neighbour, neighbourPath)
          .then((neighbourUrl) => prefetchImage(withPreview(neighbourUrl, viewerPreview)))
          .catch(() => {});
      }
    }, NEIGHBOUR_PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [index, files, folder, resolveUrl, kind, viewerPreview]);

  // Photos: a preview first (fast); the original once zoomed in, for full detail. HEIC too where
  // the device shows it itself (iPhone/iPad, Safari on the Mac); elsewhere it stays a preview.
  // An original that can't be shown falls back to the preview for that photo.
  const isHeic = /\.(heic|heif)$/i.test(file.name);
  const [originalFor, setOriginalFor] = useState<string | null>(null);
  const [originalFailedFor, setOriginalFailedFor] = useState<string | null>(null);
  const wantOriginal = originalFor === path;
  useEffect(() => {
    if (zoom > 1.01 && (!isHeic || showsHeicNatively()) && originalFailedFor !== path) setOriginalFor(path);
  }, [zoom, isHeic, path, originalFailedFor]);
  const previewUrl = url && withPreview(url, viewerPreview);
  // A retry asks again (the computer may still be converting the photo)
  const imageUrl = url && (wantOriginal ? url : retry?.attempt ? `${previewUrl}&retry=${retry.attempt}` : previewUrl);

  const goTo = useCallback(
    (next: number) => {
      if (next >= 0 && next < files.length) setIndex(next);
    },
    [files.length]
  );
  const goPrev = useCallback(() => goTo(index - 1), [goTo, index]);
  const goNext = useCallback(() => goTo(index + 1), [goTo, index]);

  const canZoom = ZOOMABLE.includes(kind) && !previewError && !!url;
  const minZoom = kind === 'image' ? MIN_ZOOM : 0.5;
  const maxZoom = kind === 'image' ? MAX_ZOOM : 3;
  const zoomIn = useCallback(() => setZoom((z) => Math.min(maxZoom, z * ZOOM_STEP)), [maxZoom]);
  const zoomOut = useCallback(() => setZoom((z) => Math.max(minZoom, z / ZOOM_STEP)), [minZoom]);
  const zoomReset = useCallback(() => setZoom(1), []);

  const handleDownload = useCallback(() => {
    if (!canDownload) return;
    if (share && url) downloadUrl(url, file.name, file.size);
    else download(root, path, file.size);
  }, [canDownload, share, url, downloadUrl, download, root, path, file.name, file.size]);
  const handleOpenExternally = useCallback(() => {
    if (share && url) openUrl(url, file.name, file.size);
    else openExternally(root, path, file.size);
  }, [share, url, openUrl, openExternally, root, path, file.name, file.size]);
  const handlePreviewError = useCallback((message: string) => setViewerError({ path, message }), [path]);

  // HEIC can only be shown as a preview made on the computer, which can take a while when
  // it is busy: try again a few times before offering to download it
  const heicTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(heicTimer.current), [path]);
  const handleImageError = useCallback(
    (message: string) => {
      const attempt = retry?.attempt ?? 0;
      if (isHeic && wantOriginal) {
        // The original HEIC didn't show (e.g. an older iOS): stay on the preview
        setOriginalFailedFor(path);
        setOriginalFor(null);
        return;
      }
      if (!isHeic || wantOriginal || attempt >= HEIC_RETRIES) {
        handlePreviewError(message);
        return;
      }
      setHeicRetry({ path, attempt, waiting: true });
      clearTimeout(heicTimer.current);
      heicTimer.current = setTimeout(() => setHeicRetry({ path, attempt: attempt + 1, waiting: false }), HEIC_RETRY_MS * (attempt + 1));
    },
    [retry, isHeic, wantOriginal, path, handlePreviewError]
  );

  // Keyboard shortcuts on web
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.key === 'ArrowLeft') goPrev();
      else if (event.key === 'ArrowRight') goNext();
      else if (event.key === 'Escape') navigation.goBack();
      else if (canZoom && (event.key === '+' || event.key === '=')) zoomIn();
      else if (canZoom && event.key === '-') zoomOut();
      else if (canZoom && event.key === '0') zoomReset();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, navigation, canZoom, zoomIn, zoomOut, zoomReset]);

  // TV remote: on a photo, ← / → change file (the photo area has focus; videos and
  // documents keep focus in their own controls and use the on-screen arrows)
  const remoteOnStage = isTV && kind === 'image';
  const [stageFocused, setStageFocused] = useState(false);
  useTVRemote((key) => {
    if (key === 'rewind' || (stageFocused && key === 'left')) goPrev();
    else if (key === 'fastForward' || (stageFocused && key === 'right')) goNext();
  });

  // Horizontal swipe to change file (not while zoomed in, and not on scrolling content)
  const swipeEnabled = files.length > 1 && zoom <= 1 && (!NO_SWIPE.includes(kind) || !!previewError);
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .enabled(swipeEnabled)
    .maxPointers(1)
    .activeOffsetX([-20, 20])
    .failOffsetY([-25, 25])
    .onUpdate((event) => {
      // Resist at the ends of the list
      const atEdge = (event.translationX > 0 && !hasPrev) || (event.translationX < 0 && !hasNext);
      swipeX.setValue(atEdge ? event.translationX / 4 : event.translationX);
    })
    .onEnd((event) => {
      const goingNext = event.translationX < -SWIPE_DISTANCE || event.velocityX < -SWIPE_VELOCITY;
      const goingPrev = event.translationX > SWIPE_DISTANCE || event.velocityX > SWIPE_VELOCITY;
      if (goingNext && hasNext) goNext();
      else if (goingPrev && hasPrev) goPrev();
      else Animated.spring(swipeX, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
    });

  const renderViewer = () => {
    if (loadError) {
      return (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={48} color="rgba(255,255,255,0.6)" />
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable style={({ focused }) => [styles.retryButton, tvFocus(focused)]} onPress={load} testID="viewer-retry-button">
            <Ionicons name="refresh" size={16} color="#fff" />
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    if (!url) {
      return (
        <View style={styles.centered} testID="viewer-loading">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      );
    }
    if (previewError) {
      return (
        <FallbackViewer
          name={file.name}
          size={file.size}
          message={`${previewError}. You can open it in another app or download it.`}
          onOpenExternally={handleOpenExternally}
          onDownload={handleDownload}
          canDownload={canDownload}
        />
      );
    }

    const common = {
      url,
      name: file.name,
      size: file.size,
      zoom,
      onError: handlePreviewError,
      onOpenExternally: handleOpenExternally,
      onDownload: handleDownload,
      canDownload,
    };
    switch (kind) {
      case 'video':
      case 'audio':
        return <MediaPlayer key={path} url={url} kind={kind} onError={handlePreviewError} />;
      case 'image':
        if (retry?.waiting) {
          return (
            <View style={styles.centered} testID="viewer-preparing">
              <ActivityIndicator size="large" color="#fff" />
              <Text style={styles.preparingText}>Preparing photo…</Text>
            </View>
          );
        }
        return <ZoomableImage key={`${path}#${retry?.attempt ?? 0}`} url={imageUrl || url} zoom={zoom} onZoomChange={setZoom} onError={handleImageError} />;
      case 'text':
        return <TextViewer key={path} url={url} zoom={zoom} onError={handlePreviewError} />;
      case 'pdf':
        return <PdfViewer key={path} {...common} />;
      case 'docx':
        return <DocxViewer key={path} {...common} />;
      default:
        return (
          <FallbackViewer
            name={file.name}
            size={file.size}
            onOpenExternally={handleOpenExternally}
            onDownload={handleDownload}
            canDownload={canDownload}
          />
        );
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <StatusBar barStyle="light-content" />

      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <IconButton icon="arrow-back" label="Back" onPress={() => navigation.goBack()} testID="viewer-back-button" />
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={1}>
            {file.name}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1} testID="viewer-position">
            {files.length > 1 ? `${index + 1} of ${files.length} · ` : ''}
            {formatFileSize(file.size)}
          </Text>
        </View>

        {canZoom && (
          <View style={styles.zoomGroup}>
            <IconButton icon="remove" label="Zoom out" onPress={zoomOut} disabled={zoom <= minZoom + 0.001} testID="zoom-out-button" />
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={zoomReset} hitSlop={6} testID="zoom-reset-button" accessibilityLabel="Reset zoom">
              <Text style={styles.zoomText}>{Math.round(zoom * 100)}%</Text>
            </Pressable>
            <IconButton icon="add" label="Zoom in" onPress={zoomIn} disabled={zoom >= maxZoom - 0.001} testID="zoom-in-button" />
          </View>
        )}

        <IconButton
          icon={Platform.OS === 'web' ? 'open-outline' : 'share-outline'}
          label={Platform.OS === 'web' ? 'Open in new tab' : 'Open in another app'}
          onPress={handleOpenExternally}
          testID="viewer-open-button"
        />
        {canDownload && (
          <IconButton icon="download-outline" label="Download" onPress={handleDownload} testID="viewer-download-button" />
        )}
      </View>

      <GestureDetector gesture={swipe}>
        <Animated.View style={[styles.stage, { transform: [{ translateX: swipeX }] }]} collapsable={false}>
          {remoteOnStage ? (
            <Pressable
              hasTVPreferredFocus
              onFocus={() => setStageFocused(true)}
              onBlur={() => setStageFocused(false)}
              style={styles.stage}
              testID="viewer-stage"
              accessibilityLabel={`${file.name}. Left and right change the file`}
            >
              {renderViewer()}
            </Pressable>
          ) : (
            renderViewer()
          )}
        </Animated.View>
      </GestureDetector>

      {hasPrev && !remoteOnStage && (
        <Pressable
          onPress={goPrev}
          style={({ pressed, focused }) => [styles.navButton, styles.navLeft, pressed && styles.navPressed, tvFocus(focused)]}
          testID="viewer-prev-button"
          accessibilityLabel="Previous file"
        >
          <Ionicons name="chevron-back" size={28} color="#fff" />
        </Pressable>
      )}
      {hasNext && !remoteOnStage && (
        <Pressable
          onPress={goNext}
          style={({ pressed, focused }) => [styles.navButton, styles.navRight, pressed && styles.navPressed, tvFocus(focused)]}
          testID="viewer-next-button"
          accessibilityLabel="Next file"
        >
          <Ionicons name="chevron-forward" size={28} color="#fff" />
        </Pressable>
      )}

      {overlay}
    </View>
  );
};

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

const IconButton: React.FC<IconButtonProps> = ({ icon, label, onPress, disabled, testID }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    testID={testID}
    accessibilityLabel={label}
    accessibilityRole="button"
    hitSlop={6}
    style={({ pressed, focused }) => [styles.iconButton, pressed && styles.iconButtonPressed, disabled && styles.disabled, tvFocus(focused)]}
  >
    <Ionicons name={icon} size={22} color="#fff" />
  </Pressable>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.viewer,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.viewerBar,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    zIndex: 2,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    marginHorizontal: spacing.xs,
  },
  title: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 1,
  },
  zoomGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.viewerControl,
    borderRadius: radius.pill,
    marginRight: spacing.xs,
  },
  zoomText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    minWidth: 42,
    textAlign: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconButtonPressed: {
    backgroundColor: colors.viewerControl,
  },
  disabled: {
    opacity: 0.35,
  },
  stage: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  preparingText: {
    color: 'rgba(255,255,255,0.8)',
    marginTop: 12,
    fontSize: 14,
  },
  errorText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    textAlign: 'center',
    maxWidth: 420,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  retryText: {
    color: '#fff',
    fontWeight: '600',
  },
  navButton: {
    // Centred on the window (on web the stage can grow with tall content)
    position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
    top: '50%',
    marginTop: -26,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 3,
  },
  navLeft: {
    left: spacing.md,
  },
  navRight: {
    right: spacing.md,
  },
  navPressed: {
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
});

export default FileViewerScreen;
