import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ViewerProps } from './types';

/** Web: the browser's built-in PDF viewer. */
export const PdfViewer: React.FC<ViewerProps> = ({ url }) => (
  <View style={styles.container} testID="pdf-viewer">
    <iframe src={url} title="PDF" style={{ border: 'none', width: '100%', height: '100%' }} />
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
