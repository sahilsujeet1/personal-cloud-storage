import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, Platform } from 'react-native';

interface TextViewerProps {
  url: string;
  zoom?: number; // scales the font; 1 = 13px
  onError: (message: string) => void;
}

// Show at most the first 512 KB; bigger files are offered for download
const MAX_PREVIEW_BYTES = 512 * 1024;

export const TextViewer: React.FC<TextViewerProps> = ({ url, zoom = 1, onError }) => {
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(url, { headers: { Range: `bytes=0-${MAX_PREVIEW_BYTES - 1}` } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.text();
        const total = Number(res.headers.get('content-range')?.split('/')[1] || 0);
        if (!cancelled) {
          setText(body);
          setTruncated(total > MAX_PREVIEW_BYTES);
        }
      } catch {
        if (!cancelled) onError('Could not load this file');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, onError]);

  if (text === null) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#1976d2" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} testID="text-viewer">
      <ScrollView horizontal>
        <Text style={[styles.text, { fontSize: 13 * zoom, lineHeight: 19 * zoom }]} selectable>
          {text}
        </Text>
      </ScrollView>
      {truncated && (
        <Text style={styles.notice}>Showing the first 512 KB. Download the file to see all of it.</Text>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: 20,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 13,
    color: '#222',
  },
  notice: {
    marginTop: 16,
    color: '#888',
    fontStyle: 'italic',
  },
});
