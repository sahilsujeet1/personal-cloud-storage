import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { ViewerProps } from './types';

// Larger documents are rendered too slowly in the browser; offer download instead
const MAX_DOCX_BYTES = 30 * 1024 * 1024;

/** Removes links that could run script in the app (e.g. javascript: URLs in a crafted .docx). */
function neutralizeLinks(container: HTMLElement): void {
  container.querySelectorAll('a[href]').forEach((anchor) => {
    const href = anchor.getAttribute('href') || '';
    if (/^(https?:|mailto:|#)/i.test(href)) {
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
    } else {
      anchor.removeAttribute('href');
    }
  });
}

/** Web: renders .docx to HTML in the page with docx-preview. */
export const DocxViewer: React.FC<ViewerProps> = ({ url, size, onError, zoom = 1 }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (size > MAX_DOCX_BYTES) throw new Error('too large');
        const [{ renderAsync }, res] = await Promise.all([import('docx-preview'), fetch(url)]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled || !containerRef.current) return;
        await renderAsync(blob, containerRef.current, undefined, { inWrapper: true });
        neutralizeLinks(containerRef.current);
      } catch {
        if (!cancelled) onError('This document could not be displayed in the browser');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, size, onError]);

  return (
    <ScrollView style={styles.container} testID="docx-viewer">
      {loading && (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color="#1976d2" />
        </View>
      )}
      <div ref={containerRef} style={{ zoom }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#e9e9e9',
  },
  loading: {
    padding: 40,
    alignItems: 'center',
  },
});
