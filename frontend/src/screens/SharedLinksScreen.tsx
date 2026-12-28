import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { sharingService, ShareSummary, ReceivedShare, shareLink } from '../services/sharing.service';
import { errorMessage } from '../services/api';
import { copyText } from '../utils/clipboard';
import { confirmAction, notify } from '../utils/confirm';
import { ShareModal } from '../components/ShareModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { useScrollJump } from '../components/ScrollJump';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

type Tab = 'mine' | 'received';

/** Links I shared (manage access, copy, stop sharing) and links shared with me. */
const SharedLinksScreen: React.FC<any> = ({ navigation }) => {
  const [tab, setTab] = useState<Tab>('mine');
  const jump = useScrollJump();
  const [mine, setMine] = useState<ShareSummary[]>([]);
  const [received, setReceived] = useState<ReceivedShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShareSummary | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ownShares, sharedWithMe] = await Promise.all([sharingService.listMine(), sharingService.listReceived()]);
      setMine(ownShares);
      setReceived(sharedWithMe);
    } catch (err) {
      setError(errorMessage(err, 'Could not load shared links'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const copy = async (share: { token: string; url: string }, id: string) => {
    if (await copyText(shareLink(share))) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const revoke = (share: ShareSummary) =>
    confirmAction('Stop sharing?', `The link to “${share.title}” will stop working for everyone.`, 'Stop sharing', async () => {
      try {
        await sharingService.revoke(share.id);
        load();
      } catch (err) {
        notify('Could not stop sharing', errorMessage(err, 'Please try again.'));
      }
    });

  const renderMine = ({ item }: { item: ShareSummary }) => (
    <View style={styles.card} testID={`share-row-${item.title}`}>
      <View style={styles.cardTop}>
        <View style={styles.icon}>
          <Ionicons name={item.access === 'anyone' ? 'globe-outline' : 'people-outline'} size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.meta} numberOfLines={2}>
            {item.access === 'anyone' ? 'Anyone with the link' : item.recipients.join(', ')}
            {!item.allowDownload ? ' · view only' : ''}
            {item.expiresAt ? ` · expires ${new Date(item.expiresAt).toLocaleDateString()}` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Action icon={copiedId === item.id ? 'checkmark' : 'copy-outline'} label={copiedId === item.id ? 'Copied' : 'Copy link'} onPress={() => copy(item, item.id)} testID={`copy-${item.title}`} />
        <Action icon="open-outline" label="Open" onPress={() => navigation.navigate('SharedView', { token: item.token, signedIn: true })} testID={`open-${item.title}`} />
        <Action icon="people-outline" label="Manage access" onPress={() => setEditing(item)} testID={`manage-${item.title}`} />
        <Action icon="close-circle-outline" label="Stop sharing" danger onPress={() => revoke(item)} testID={`revoke-${item.title}`} />
      </View>
    </View>
  );

  const renderReceived = ({ item }: { item: ReceivedShare }) => (
    <Pressable
      style={({ pressed, focused }) => [styles.card, pressed && { backgroundColor: colors.surfaceMuted }, tvFocus(focused)]}
      onPress={() => navigation.navigate('SharedView', { token: item.token, signedIn: true })}
      testID={`received-${item.title}`}
    >
      <View style={styles.cardTop}>
        <View style={styles.icon}>
          <Ionicons name="mail-open-outline" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.meta}>
            From {item.ownerName} · {item.itemCount} item{item.itemCount !== 1 ? 's' : ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
      </View>
    </Pressable>
  );

  return (
    <Screen>
      <View style={styles.tabs}>
        {(['mine', 'received'] as Tab[]).map((value) => (
          <Pressable
            key={value}
            onPress={() => setTab(value)}
            style={({ focused }) => [styles.tab, tab === value && styles.tabSelected, tvFocus(focused)]}
            testID={`tab-${value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
          >
            <Text style={[styles.tabText, tab === value && styles.tabTextSelected]}>
              {value === 'mine' ? `Shared by me (${mine.length})` : `Shared with me (${received.length})`}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
      ) : error ? (
        <EmptyState icon="alert-circle-outline" tone="danger" title="Something went wrong" message={error} />
      ) : tab === 'mine' ? (
        <FlatList
          {...jump.listProps}
          data={mine}
          keyExtractor={(s) => s.id}
          renderItem={renderMine}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          ListEmptyComponent={
            <EmptyState
              icon="share-social-outline"
              title="Nothing shared yet"
              message="Open a computer, select files or folders, and choose Share."
            />
          }
        />
      ) : (
        <FlatList
          {...jump.listProps}
          data={received}
          keyExtractor={(s) => s.token}
          renderItem={renderReceived}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          ListEmptyComponent={
            <EmptyState icon="mail-outline" title="Nothing shared with you" message="Links people share with your email address appear here." />
          }
        />
      )}
      {jump.buttons}

      <ShareModal
        visible={!!editing}
        mode="edit"
        itemsLabel={editing?.title || ''}
        initial={
          editing
            ? { access: editing.access, emails: editing.recipients, allowDownload: editing.allowDownload, share: editing }
            : undefined
        }
        onSubmit={({ access, emails, allowDownload }) => sharingService.update(editing!.id, { access, emails, allowDownload })}
        onClose={() => {
          setEditing(null);
          load();
        }}
      />
    </Screen>
  );
};

const Action: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  testID?: string;
}> = ({ icon, label, onPress, danger, testID }) => (
  <Pressable onPress={onPress} style={({ pressed, focused }) => [styles.action, pressed && { backgroundColor: colors.surfaceMuted }, tvFocus(focused)]} testID={testID}>
    <Ionicons name={icon} size={16} color={danger ? colors.danger : colors.primary} />
    <Text style={[styles.actionText, danger && { color: colors.danger }]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    margin: spacing.lg,
    marginBottom: 0,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  tabSelected: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabText: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '500',
  },
  tabTextSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
  list: {
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadow,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  meta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});

export default SharedLinksScreen;
