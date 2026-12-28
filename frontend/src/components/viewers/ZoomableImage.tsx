import React, { useEffect, useRef } from 'react';
import { Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface ZoomableImageProps {
  url: string;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onError: (message: string) => void;
}

/**
 * Image with zoom: pinch (touch), double-tap / double-click, mouse wheel (web),
 * or the viewer's +/− buttons via the `zoom` prop. Drag to pan while zoomed.
 */
export const ZoomableImage: React.FC<ZoomableImageProps> = ({ url, zoom, onZoomChange, onError }) => {
  const scale = useRef(new Animated.Value(zoom)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const offset = useRef({ x: 0, y: 0 });
  const pinchStart = useRef(zoom);
  const zoomRef = useRef(zoom);
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);

  // Keep the animated scale in sync with zoom changes from buttons/keyboard
  useEffect(() => {
    zoomRef.current = zoom;
    scale.setValue(zoom);
    if (zoom <= MIN_ZOOM) {
      offset.current = { x: 0, y: 0 };
      translateX.setValue(0);
      translateY.setValue(0);
    }
  }, [zoom, scale, translateX, translateY]);

  // Web: mouse wheel / trackpad pinch zooms
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const node = containerRef.current as unknown as HTMLElement | null;
    if (!node || !node.addEventListener) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      onZoomChange(clamp(zoomRef.current * factor, MIN_ZOOM, MAX_ZOOM));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [onZoomChange]);

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      pinchStart.current = zoomRef.current;
    })
    .onUpdate((event) => {
      scale.setValue(clamp(pinchStart.current * event.scale, MIN_ZOOM * 0.8, MAX_ZOOM));
    })
    .onEnd((event) => {
      onZoomChange(clamp(pinchStart.current * event.scale, MIN_ZOOM, MAX_ZOOM));
    });

  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(zoom > MIN_ZOOM)
    .onUpdate((event) => {
      translateX.setValue(offset.current.x + event.translationX);
      translateY.setValue(offset.current.y + event.translationY);
    })
    .onEnd((event) => {
      offset.current = { x: offset.current.x + event.translationX, y: offset.current.y + event.translationY };
    });

  const doubleTap = Gesture.Tap()
    .runOnJS(true)
    .numberOfTaps(2)
    .onEnd(() => {
      onZoomChange(zoomRef.current > MIN_ZOOM ? MIN_ZOOM : DOUBLE_TAP_ZOOM);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  return (
    <GestureDetector gesture={gesture}>
      <View ref={containerRef} style={styles.container} testID="image-viewer" collapsable={false}>
        <Animated.Image
          source={{ uri: url }}
          style={[styles.image, { transform: [{ translateX }, { translateY }, { scale }] }]}
          resizeMode="contain"
          onError={() => onError('This image format cannot be displayed on this device')}
        />
      </View>
    </GestureDetector>
  );
};

/** Warm the cache for an image the user is likely to open next. */
export function prefetchImage(url: string): void {
  Image.prefetch(url).catch(() => {});
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  image: {
    flex: 1,
    width: '100%',
  },
});
