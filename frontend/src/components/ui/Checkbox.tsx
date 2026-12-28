import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';

/** Round selection checkbox used by list rows and grid tiles. */
export const Checkbox: React.FC<{ checked: boolean; testID?: string }> = ({ checked, testID }) => (
  <View
    style={[styles.box, checked && styles.checked]}
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
  >
    {checked && <Ionicons name="checkmark" size={14} color="#fff" />}
  </View>
);

const styles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textFaint,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});
