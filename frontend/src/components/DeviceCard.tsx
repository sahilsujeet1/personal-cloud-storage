import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Device } from '../services/device.service';

interface DeviceCardProps {
  device: Device;
}

const DeviceCard: React.FC<DeviceCardProps> = ({ device }) => {
  const isOnline = device.status === 'online';
  const statusColor = isOnline ? '#4caf50' : '#f44336';
  const statusText = isOnline ? 'Online' : 'Offline';

  // Format last seen time
  const formatLastSeen = (lastSeenAt: string): string => {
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

  const driveCount = device.drives.length;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.titleSection}>
          <Text style={styles.deviceName}>{device.name}</Text>
          <Text style={styles.driveCount}>
            {driveCount} drive{driveCount !== 1 ? 's' : ''}
          </Text>
        </View>
        <View
          style={[styles.statusBadge, { backgroundColor: statusColor }]}
          testID={`device-status-${device.id}`}
        >
          <Text style={[styles.statusText, { color: statusColor }]}>
            {statusText}
          </Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.lastSeenLabel}>Last seen:</Text>
        <Text style={styles.lastSeenValue}>
          {formatLastSeen(device.lastSeenAt)}
        </Text>
      </View>

      {driveCount > 0 && (
        <View style={styles.drivesSection}>
          <Text style={styles.drivesLabel}>Drives:</Text>
          <View style={styles.drivesList}>
            {device.drives.slice(0, 3).map((drive) => (
              <View key={drive.id} style={styles.driveItem}>
                <Text style={styles.driveName}>{drive.name}</Text>
                <Text style={styles.driveSize}>
                  {(drive.size / 1000000000).toFixed(1)} GB
                </Text>
              </View>
            ))}
            {driveCount > 3 && (
              <Text style={styles.moreText}>+{driveCount - 3} more</Text>
            )}
          </View>
        </View>
      )}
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
  driveCount: {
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
  },
  cardBody: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    marginBottom: 12,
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
  drivesSection: {
    marginTop: 8,
  },
  drivesLabel: {
    fontSize: 12,
    color: '#999',
    marginBottom: 8,
    fontWeight: '600',
  },
  drivesList: {
    backgroundColor: '#f9f9f9',
    borderRadius: 6,
    padding: 8,
  },
  driveItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  driveName: {
    fontSize: 12,
    color: '#333',
    fontWeight: '500',
  },
  driveSize: {
    fontSize: 12,
    color: '#666',
  },
  moreText: {
    fontSize: 11,
    color: '#1976d2',
    fontStyle: 'italic',
    marginTop: 4,
  },
});

export default DeviceCard;
