import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors, MAX_CONTENT_WIDTH } from '../../theme';

interface ScreenProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

/** Full-height page background with content centered at a comfortable width on large screens. */
export const Screen: React.FC<ScreenProps> = ({ children, style }) => (
  <View style={styles.page}>
    <View style={[styles.content, style]}>{children}</View>
  </View>
);

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
  },
});
