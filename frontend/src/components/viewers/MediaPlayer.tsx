import { useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { setAudioModeAsync } from 'expo-audio';

interface MediaPlayerProps {
  url: string;
  kind: 'video' | 'audio';
  onError: (message: string) => void;
}

/**
 * Streams video/audio on Android (ExoPlayer) and iOS (AVPlayer) with expo-video.
 * Players fetch byte ranges as needed, so playback starts quickly and seeking
 * doesn't download the whole file. (The browser uses MediaPlayer.web.tsx.)
 */
export const MediaPlayer = ({ url, kind, onError }: MediaPlayerProps) => {
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    // Play sound even when the iPhone's silent switch is on
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const player = useVideoPlayer(url, (p) => {
    p.play();
  });

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status, error }) => {
      if (status === 'error') errorRef.current(error?.message || 'This format cannot be played on this device');
    });
    return () => subscription.remove();
  }, [player]);

  return (
    <View style={styles.container} testID={`${kind}-player`}>
      {kind === 'audio' && <Text style={styles.audioIcon}>🎵</Text>}
      <VideoView
        player={player}
        style={kind === 'video' ? styles.video : styles.audio}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: kind === 'video' }}
        allowsPictureInPicture={false}
      />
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
  video: {
    width: '100%',
    height: '100%',
  },
  audioIcon: {
    fontSize: 96,
    marginBottom: 24,
  },
  audio: {
    width: '90%',
    maxWidth: 600,
    height: 80,
  },
});
