import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { Audio, ResizeMode, Video } from 'expo-av';

interface MediaPlayerProps {
  url: string;
  kind: 'video' | 'audio';
  onError: (message: string) => void;
}

/**
 * Streams video/audio on web (HTML5 <video>), Android (ExoPlayer) and iOS
 * (AVPlayer). Players fetch byte ranges as needed, so playback starts
 * immediately and seeking doesn't download the whole file.
 */
export const MediaPlayer: React.FC<MediaPlayerProps> = ({ url, kind, onError }) => {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Play audio even when the iPhone's silent switch is on
      Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
    }
  }, []);

  return (
    <View style={styles.container} testID={`${kind}-player`}>
      {kind === 'audio' && <Text style={styles.audioIcon}>🎵</Text>}
      <Video
        source={{ uri: url }}
        style={kind === 'video' ? styles.video : styles.audio}
        videoStyle={kind === 'video' ? styles.video : undefined}
        useNativeControls
        shouldPlay
        resizeMode={ResizeMode.CONTAIN}
        onError={(error) => onError(String(error || 'This format cannot be played on this device'))}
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
    height: 60,
  },
});
