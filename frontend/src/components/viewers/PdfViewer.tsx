import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { ViewerProps } from './types';
import { FallbackViewer } from './FallbackViewer';

/**
 * iOS: in-app WebView (WKWebView renders PDFs natively).
 * Android: its WebView can't render PDFs, so hand the file to a PDF app.
 */
export const PdfViewer: React.FC<ViewerProps> = ({ url, name, size, onError, onOpenExternally, onDownload, canDownload }) => {
  if (Platform.OS === 'ios') {
    return (
      <WebView
        source={{ uri: url }}
        style={styles.container}
        testID="pdf-viewer"
        onError={() => onError('Could not display this PDF')}
      />
    );
  }

  return (
    <FallbackViewer
      name={name}
      size={size}
      message="PDFs open in your PDF app on Android."
      onOpenExternally={onOpenExternally}
      onDownload={onDownload}
      canDownload={canDownload}
    />
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
