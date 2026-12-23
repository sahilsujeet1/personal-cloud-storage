import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

interface ImageViewerProps {
  url: string;
  onError: (message: string) => void;
}

export const ImageViewer: React.FC<ImageViewerProps> = ({ url, onError }) => (
  <View style={styles.container} testID="image-viewer">
    <Image
      source={{ uri: url }}
      style={styles.image}
      resizeMode="contain"
      onError={() => onError('This image format cannot be displayed on this device')}
    />
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111',
  },
  image: {
    flex: 1,
    width: '100%',
  },
});
