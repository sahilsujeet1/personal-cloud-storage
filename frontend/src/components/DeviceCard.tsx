import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Device } from '../services/device.service';

interface DeviceCardProps {
  device: Device;
}

const TYPE_LABELS: Record<Device['type'], string> = {
  WINDOWS: 'Windows',
  MACOS: 'macOS',
  LINUX: 'Linux',
};

const DeviceCard: React.FC<DeviceCardProps> = ({ device }) => {
  const isOnline = device.status === 'online';
  const statusColor = isOnline ? '#4caf50' : '#9e9e9e';
  const statusText = isOnline ? 'Online' : 'Offline';

  // Format last seen time
  const formatLastSeen = (lastSeenAt?: string): string => {
    if (!lastSeenAt) return 'Never connected';
    const now = new Date();
    const last = new Date(lastSeenAt);
    const diffMs = now.getTime() - last.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return last.toLocaleDateString();
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.titleSection}>
          <Text style={styles.deviceName}>
            {device.name}
            {device.isPasswordProtected && ' 🔒'}
          </Text>
          <Text style={styles.deviceType}>{TYPE_LABELS[device.type] || device.type}</Text>
        </View>
        <View
          style={[styles.statusBadge, { backgroundColor: statusColor }]}
          testID={`device-status-${device.id}`}
        >
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.lastSeenLabel}>{isOnline ? 'Connected since:' : 'Last seen:'}</Text>
        <Text style={styles.lastSeenValue}>{formatLastSeen(device.lastSeenAt)}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#eee',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  titleSection: {
    flex: 1,
  },
  deviceName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  deviceType: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginLeft: 8,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
  },
  cardBody: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  lastSeenLabel: {
    fontSize: 12,
    color: '#999',
    marginBottom: 4,
  },
  lastSeenValue: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
});

export default DeviceCard;
