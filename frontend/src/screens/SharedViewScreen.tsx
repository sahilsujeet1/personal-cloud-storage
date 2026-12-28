import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { sharingService, PublicShareView } from '../services/sharing.service';
import { authService } from '../services/auth.service';
import { errorCode, errorMessage } from '../services/api';
import { setPendingShare } from '../state/pendingShare';
import { useFileTransfer } from '../hooks/useFileTransfer';
import { FileListItem } from '../components/FileListItem';
import { FolderItem } from '../components/FolderItem';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { useScrollJump } from '../components/ScrollJump';
import { colors, radius, shadow, spacing } from '../theme';
import { tvFocus } from '../tv';

interface Row {
  name: string;
  type: 'file' | 'dir';
  size: number;
  modifiedAt: string;
  index: number; // share item
  path: string; // path inside the share item ('' for the item itself)
}

/**
 * Page behind a share link (/s/<token>): anyone-links open directly; invite-only
 * links need sign-in with an invited email.
 * Route params: { token, signedIn }
 */
const SharedViewScreen: React.FC<any> = ({ navigation, route }) => {
  const jump = useScrollJump();
  const { token } = route.params;
  const signedIn: boolean = !!route.params?.signedIn;
  const [share, setShare] = useState<PublicShareView | null>(null);
  const [problem, setProblem] = useState<{ code?: string; message: string } | null>(null);
  const [folder, setFolder] = useState<{ index: number; name: string; segments: string[] } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const { downloadUrl, overlay } = useFileTransfer();

  const showProblem = (err: unknown) => {
    const code = errorCode(err);
    setProblem({
      code,
      message: code === 'DEVICE_OFFLINE' ? 'The computer sharing this is offline right now. Try again later.' : errorMessage(err, 'Could not open this link'),
    });
  };

  const loadShare = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    try {
      const view = await sharingService.view(token);
      setShare(view);
      setRows(view.items.map((item) => ({ name: item.name, type: item.type, size: 0, modifiedAt: '', index: item.index, path: '' })));
      navigation.setOptions?.({ title: view.title });
    } catch (err) {
      showProblem(err);
    } finally {
      setLoading(false);
    }
  }, [token, navigation]);

  useEffect(() => {
    loadShare();
  }, [loadShare]);

  // Signing in (or out) keeps this screen mounted: it exists in both the signed-out
  // and signed-in navigators. Reload so access is re-checked with the new session.
  const sessionRef = useRef<string | null | undefined>(undefined);
  useEffect(
    () =>
      authService.onSessionChange((sessionToken) => {
        if (sessionRef.current !== undefined && sessionRef.current === sessionToken) return; // nothing changed
        sessionRef.current = sessionToken;
        setFolder(null);
        loadShare();
      }),
    [loadShare]
  );

  const openFolder = async (index: number, name: string, segments: string[]) => {
    setLoading(true);
    try {
      const listing = await sharingService.list(token, index, segments.join('/'));
      const prefix = segments.length ? `${segments.join('/')}/` : '';
      setRows(listing.entries.map((e) => ({ ...e, index, path: prefix + e.name })));
      setFolder({ index, name, segments });
    } catch (err) {
      showProblem(err);
    } finally {
      setLoading(false);
    }
  };

  const goUp = () => {
    if (!folder) return;
    if (folder.segments.length === 0) {
      setFolder(null);
      loadShare();
    } else {
      openFolder(folder.index, folder.name, folder.segments.slice(0, -1));
    }
  };

  const fileRows = rows.filter((r) => r.type === 'file');

  const openFile = (row: Row) => {
    navigation.navigate('FileViewer', {
      share: { token, allowDownload: share?.allowDownload ?? false },
      files: fileRows.map((r) => ({ name: r.name, size: r.size, shareIndex: r.index, sharePath: r.path })),
      index: Math.max(0, fileRows.findIndex((r) => r.index === row.index && r.path === row.path)),
    });
  };

  const download = async (row: Row) => {
    try {
      downloadUrl(await sharingService.getLink(token, row.index, row.path), row.name, row.size);
    } catch (err) {
      showProblem(err);
    }
  };

  if (loading && !share && !problem) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} testID="shared-loading" />
      </Screen>
    );
  }

  if (problem && !share) {
    const needsSignIn = problem.code === 'SIGN_IN_REQUIRED';
    const notInvited = problem.code === 'NOT_INVITED';
    return (
      <Screen>
        <EmptyState
          icon={needsSignIn ? 'lock-closed-outline' : notInvited ? 'person-remove-outline' : 'link-outline'}
          tone={needsSignIn ? 'neutral' : 'warning'}
          title={
            needsSignIn
              ? 'Sign in to open this link'
              : notInvited
              ? 'You don’t have access'
              : problem.code === 'SHARE_REVOKED' || problem.code === 'SHARE_EXPIRED'
              ? 'This link no longer works'
              : 'Can’t open this link'
          }
          message={problem.message}
        >
          {needsSignIn && !signedIn && (
            <Button
              title="Sign in"
              icon="log-in-outline"
              onPress={() => {
                setPendingShare(token);
                navigation.navigate('Login');
              }}
              testID="shared-sign-in"
            />
          )}
          {notInvited && (
            <Button
              title="Use a different account"
              variant="secondary"
              onPress={() => {
                setPendingShare(token);
                void authService.signOut();
              }}
              testID="shared-switch-account"
            />
          )}
          {problem.code === 'DEVICE_OFFLINE' && <Button title="Retry" icon="refresh" onPress={loadShare} />}
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        {...jump.listProps}
        data={rows}
        keyExtractor={(row) => `${row.index}:${row.path}:${row.name}`}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          share ? (
            <View>
              <View style={styles.headerCard}>
                <View style={styles.headerIcon}>
                  <Ionicons name="share-social" size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {share.title}
                  </Text>
                  <Text style={styles.subtitle}>Shared by {share.ownerName}</Text>
                  <View style={styles.badges}>
                    <Badge icon={share.access === 'anyone' ? 'globe-outline' : 'lock-closed-outline'} text={share.access === 'anyone' ? 'Anyone with the link' : 'Invited people only'} />
                    {!share.allowDownload && <Badge icon="eye-outline" text="View only" />}
                    {share.expiresAt && <Badge icon="time-outline" text={`Expires ${new Date(share.expiresAt).toLocaleDateString()}`} />}
                  </View>
                </View>
              </View>
              {!share.deviceOnline && (
                <View style={styles.offline}>
                  <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
                  <Text style={styles.offlineText}>The computer sharing this is offline, so files can’t be opened right now.</Text>
                </View>
              )}
              {folder && (
                <Pressable onPress={goUp} style={({ focused }) => [styles.back, tvFocus(focused)]} testID="shared-up">
                  <Ionicons name="arrow-back" size={16} color={colors.primary} />
                  <Text style={styles.backText} numberOfLines={1}>
                    {[folder.name, ...folder.segments].join(' › ')}
                  </Text>
                </Pressable>
              )}
              {problem && <Text style={styles.inlineError}>{problem.message}</Text>}
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) =>
          item.type === 'dir' ? (
            <View style={styles.rowWrap}>
              <FolderItem
                folder={item}
                onPress={() =>
                  folder ? openFolder(item.index, folder.name, [...folder.segments, item.name]) : openFolder(item.index, item.name, [])
                }
              />
            </View>
          ) : (
            <View style={styles.rowWrap}>
              <FileListItem
                file={item}
                onOpen={() => openFile(item)}
                onDownload={() => download(item)}
                showDownload={!!share?.allowDownload}
              />
            </View>
          )
        }
        ListEmptyComponent={loading ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.empty}>This folder is empty</Text>}
      />
      {jump.buttons}
      {overlay}
    </Screen>
  );
};

const Badge: React.FC<{ icon: keyof typeof Ionicons.glyphMap; text: string }> = ({ icon, text }) => (
  <View style={styles.badge}>
    <Ionicons name={icon} size={12} color={colors.textMuted} />
    <Text style={styles.badgeText}>{text}</Text>
  </View>
);

const styles = StyleSheet.create({
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    padding: spacing.lg,
  },
  headerCard: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadow,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  badgeText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  offlineText: {
    flex: 1,
    color: colors.warning,
    fontSize: 13,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  backText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  inlineError: {
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  rowWrap: {
    backgroundColor: colors.surface,
  },
  separator: {
    height: 1,
    backgroundColor: colors.border,
  },
  empty: {
    textAlign: 'center',
    color: colors.textMuted,
    padding: spacing.lg,
  },
});

export default SharedViewScreen;
