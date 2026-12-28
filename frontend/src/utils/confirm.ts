import { Alert, Platform } from 'react-native';

/** Cross-platform confirmation (Alert buttons don't render on web). */
export function confirmAction(title: string, message: string, actionLabel: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: actionLabel, style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true } // Android back button / TV remote Back closes it (= Cancel)
  );
}

/** Cross-platform notice. */
export function notify(title: string, message: string): void {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}
