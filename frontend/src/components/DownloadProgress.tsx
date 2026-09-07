import React from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { formatFileSize, formatSpeed, formatETA } from '../utils/format';

interface DownloadProgressProps {
  visible: boolean;
  fileName: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
  speed?: number;
  eta?: number;
  onCancel: () => void;
}

export const DownloadProgress: React.FC<DownloadProgressProps> = ({
  visible,
  fileName,
  percent,
  bytesDownloaded,
  totalBytes,
  speed = 0,
  eta = 0,
  onCancel,
}) => {
  return (
    <Modal
      testID="download-progress"
      visible={visible}
      transparent
      animationType="fade"
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <Text style={styles.title}>Downloading</Text>
          <Text style={styles.fileName} numberOfLines={2}>
            {fileName}
          </Text>

          <View style={styles.progressBar}>
            <View
              style={[styles.progressFill, { width: `${percent}%` }]}
            />
          </View>

          <View style={styles.stats}>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Progress</Text>
              <Text style={styles.statValue}>{percent}%</Text>
            </View>

            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Downloaded</Text>
              <Text style={styles.statValue}>
                {formatFileSize(bytesDownloaded)} / {formatFileSize(totalBytes)}
              </Text>
            </View>

            {speed > 0 && (
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>Speed</Text>
                <Text style={styles.statValue}>{formatSpeed(speed)}</Text>
              </View>
            )}

            {eta > 0 && (
              <View style={styles.statRow}>
                <Text style={styles.statLabel}>ETA</Text>
                <Text style={styles.statValue}>{formatETA(eta)}</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            onPress={onCancel}
            style={styles.cancelButton}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: '80%',
    maxWidth: 400,
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  fileName: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
  },
  progressBar: {
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#4CAF50',
  },
  stats: {
    marginBottom: 16,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
  },
  statValue: {
    fontSize: 12,
    fontWeight: '500',
    color: '#333',
  },
  cancelButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: '#f0f0f0',
    borderRadius: 6,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
});
