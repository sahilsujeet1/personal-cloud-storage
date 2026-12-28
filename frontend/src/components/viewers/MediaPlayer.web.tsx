import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

interface MediaPlayerProps {
  url: string;
  kind: 'video' | 'audio';
  onError: (message: string) => void;
}

const SLOW_HINT_MS = 10_000;

/**
 * Browser player: a plain <video>/<audio> element (starts loading at once,
 * plays inline on iPhones, seeks with HTTP range requests). Shows a spinner
 * while buffering, a hint when loading is slow (the computer's upload speed is
 * the limit when reached over the internet), and a clear message when the
 * browser can't decode the file (e.g. iPhone HEVC videos outside Safari).
 */
export const MediaPlayer: React.FC<MediaPlayerProps> = ({ url, kind, onError }) => {
  const [buffering, setBuffering] = useState(true);
  const [slow, setSlow] = useState(false);
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    setBuffering(true);
    setSlow(false);
  }, [url]);

  useEffect(() => {
    if (!buffering) {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_MS);
    return () => clearTimeout(timer);
  }, [buffering, url]);

  const handleError = (event: any) => {
    const code = event?.currentTarget?.error?.code;
    const message =
      code === 4 // MEDIA_ERR_SRC_NOT_SUPPORTED
        ? kind === 'video'
          ? 'This browser can’t play this video’s format (iPhone HEVC videos play in Safari)'
          : 'This browser can’t play this audio format'
        : 'The file stopped loading';
    errorRef.current(message);
  };

  const common = {
    src: url,
    controls: true,
    autoPlay: true,
    preload: 'auto',
    playsInline: true,
    onWaiting: () => setBuffering(true),
    onStalled: () => setBuffering(true),
    onCanPlay: () => setBuffering(false),
    onPlaying: () => setBuffering(false),
    onError: handleError,
  };

  return (
    <View style={styles.container} testID={`${kind}-player`}>
      {kind === 'audio' && <Text style={styles.audioIcon}>🎵</Text>}
      {kind === 'video'
        ? React.createElement('video', { ...common, style: { width: '100%', height: '100%', objectFit: 'contain', background: '#000' } })
        : React.createElement('audio', { ...common, style: { width: '90%', maxWidth: 600 } })}
      {buffering && (
        <View style={styles.overlay} pointerEvents="none" testID="media-buffering">
          <ActivityIndicator size="large" color="#fff" />
          {slow && <Text style={styles.hint}>Still loading… the computer’s upload speed limits how fast this starts.</Text>}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  audioIcon: {
    fontSize: 96,
    marginBottom: 24,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  hint: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 360,
    paddingHorizontal: 16,
  },
});
