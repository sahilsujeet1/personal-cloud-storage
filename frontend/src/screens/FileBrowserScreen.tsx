import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Modal,
  SectionList,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Platform,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { fileService, Drive, Entry, joinPath, previewSize, PropertiesResult, SearchHit, SearchResult, withPreview } from '../services/file.service';
import { deviceService } from '../services/device.service';
import { storageService } from '../services/storage.service';
import { storageIcon } from '../components/StorageCard';
import { errorCode, errorMessage } from '../services/api';
import { BreadcrumbNav, BreadcrumbItem } from '../components/BreadcrumbNav';
import { FileListItem } from '../components/FileListItem';
import { FolderItem } from '../components/FolderItem';
import { PasswordModal } from '../components/PasswordModal';
import { useFileTransfer } from '../hooks/useFileTransfer';
import { formatFileSize } from '../utils/format';
import { sizeSummary } from '../utils/storageSize';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { LayoutSwitcher } from '../components/LayoutSwitcher';
import { FileTile } from '../components/FileTile';
import { useFileLayout, useGroupBy, useSortOrder } from '../state/preferences';
import { arrange, CATEGORY_LABELS, DATE_LABELS, Filters, filtersActive, NO_FILTERS, SIZE_BUCKETS } from '../utils/arrange';
import { ArrangeMenu } from '../components/ArrangeMenu';
import { useScrollJump } from '../components/ScrollJump';
import { fileKind } from '../utils/fileKind';
import { confirmAction, notify } from '../utils/confirm';
import { SelectionBar, SelectionAction } from '../components/SelectionBar';
import { TextPromptModal } from '../components/TextPromptModal';
import { DestinationPickerModal, Destination } from '../components/DestinationPickerModal';
import { PropertiesModal } from '../components/PropertiesModal';
import { ShareModal } from '../components/ShareModal';
import { sharingService } from '../services/sharing.service';
import { PickedFile, uploadManager } from '../state/uploads';
import { canPickFolders, filesFromDrop, isIOSBrowser, pickUploads, PickKind } from '../utils/pickUploads';
import { MODAL_ANIMATION } from '../theme';
import { closeModalThen } from '../utils/afterModal';
import { GestureDetector } from 'react-native-gesture-handler';
import { useDragSelect } from '../components/DragSelect';
import { ServerSettings } from '../components/ServerSettings';
import { dragSelection } from '../utils/dragSelect';
import { modifierKeys } from '../utils/modifierKeys';
import { ConflictChoice, UploadConflict, UploadConflictModal } from '../components/UploadConflictModal';
import { colors, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '../theme';
import { isTV, tvFocus, tvFocusWide } from '../tv';

/**
 * Browse a device's drives live through the relay.
 * Location = selected drive + path segments inside it. Every location is its own
 * stack screen (params `initialDrive` + `initialPath`), so back, the Android back
 * gesture and the iOS edge swipe return to the parent folder like any native app.
 */
const SEARCH_MIN_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 350;

/** Where the search looks: the open folder only (filtered here, no request), below it, or the whole drive. */
type SearchScope = 'folder' | 'below' | 'drive';
const SEARCH_SCOPES: { key: SearchScope; label: string; short: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'folder', label: 'This folder only', short: 'This folder', icon: 'folder-outline' },
  { key: 'below', label: 'This folder and subfolders', short: 'Subfolders', icon: 'git-branch-outline' },
  { key: 'drive', label: 'Entire drive', short: 'Entire drive', icon: 'server-outline' },
];

const locationKey = (rootId: string | null, segments: string[]) => (rootId === null ? '' : `${rootId}/${joinPath(segments)}`);

/** The location an earlier file browser screen shows, from its params. */
const shownLocation = (params: any) =>
  locationKey(params?.initialDrive?.id ?? params?.initialRootId ?? null, params?.initialPath ?? []);

const FileBrowserScreen: React.FC<any> = ({ navigation, route }) => {
  const { deviceId, deviceName, isPasswordProtected, initialRootId, initialDrive, initialPath } = route.params as {
    deviceId: string;
    deviceName: string;
    isPasswordProtected?: boolean;
    initialRootId?: string;
    initialDrive?: Drive;
    initialPath?: string[];
  };

  const [drives, setDrives] = useState<Drive[]>([]);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [segments, setSegments] = useState<string[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false); // no answer from the server at all

  // Folders opened after the password was entered don't ask again
  const [locked, setLocked] = useState<boolean>(!!isPasswordProtected && !deviceService.isUnlocked(deviceId));
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  // A password-protected storage asked for its password; retry runs once it is entered
  const [storageLock, setStorageLock] = useState<{ storageId: string; name: string; retry: () => void } | null>(null);
  const [storageUnlockError, setStorageUnlockError] = useState('');
  const [storageUnlocking, setStorageUnlocking] = useState(false);
  const openedInitial = useRef(false);
  const { download, overlay: transferOverlay } = useFileTransfer(deviceId);
  const focused = useIsFocused();
  const jump = useScrollJump();

  const handleError = useCallback(
    (err: any, fallback: string, retry?: () => void) => {
      const code = errorCode(err);
      if (code === 'INVALID_PASSWORD') {
        deviceService.forgetUnlock(deviceId);
        setLocked(true);
        return;
      }
      if (code === 'STORAGE_LOCKED' && retry) {
        const data = err?.response?.data || {};
        deviceService.forgetStorageUnlock(data.storageId);
        setStorageUnlockError('');
        setStorageLock({ storageId: data.storageId, name: data.storageName || 'This storage', retry });
        return;
      }
      setOffline(code === 'DEVICE_OFFLINE');
      setServerUnreachable(!err?.response && !code);
      setError(
        code === 'DEVICE_OFFLINE'
          ? 'This computer is offline. Make sure it is on and the PCS agent is running.'
          : errorMessage(err, fallback)
      );
    },
    [deviceId]
  );

  const load = useCallback(
    async (targetDrive: Drive | null, targetSegments: string[]) => {
      setLoading(true);
      setError(null);
      try {
        if (!targetDrive) {
          setDrives(await fileService.getDrives(deviceId));
          setEntries([]);
          setTruncated(false);
        } else {
          const listing = await fileService.list(deviceId, targetDrive.id, joinPath(targetSegments));
          setEntries(listing.entries);
          setTruncated(listing.truncated);
        }
        setDrive(targetDrive);
        setSegments(targetSegments);
        setOffline(false);
      } catch (err) {
        handleError(err, 'Failed to load. Please try again.', () => load(targetDrive, targetSegments));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [deviceId, handleError]
  );

  // This screen's location: a folder pushed from another screen, else the drive list
  const startDrive = useRef(initialDrive ?? null);
  const startPath = useRef(initialPath ?? []);
  useEffect(() => {
    if (!locked) load(startDrive.current, startPath.current);
  }, [locked, load]);

  // Opened from a storage card: go straight into that drive
  useEffect(() => {
    if (openedInitial.current || !initialRootId || drive) return;
    const target = drives.find((d) => d.id === initialRootId);
    if (target) {
      openedInitial.current = true;
      if (target.status !== 'detached') load(target, []);
    }
  }, [drives, drive, initialRootId, load]);

  const handleStorageUnlock = useCallback(
    async (password: string) => {
      if (!storageLock) return;
      setStorageUnlocking(true);
      setStorageUnlockError('');
      try {
        await storageService.unlock(storageLock.storageId, deviceId, password);
        const { retry } = storageLock;
        setStorageLock(null);
        retry();
      } catch (err) {
        setStorageUnlockError(errorMessage(err, 'Incorrect password'));
      } finally {
        setStorageUnlocking(false);
      }
    },
    [storageLock, deviceId]
  );

  useEffect(() => {
    navigation.setOptions({ title: deviceName });
  }, [navigation, deviceName]);

  // Browser tab: the open folder (or drive), else the computer
  useEffect(() => {
    navigation.setOptions({ tabTitle: segments[segments.length - 1] || drive?.name || deviceName } as any);
  }, [navigation, segments, drive, deviceName]);

  /**
   * Shows another location: reloads when it is this one, goes back when an
   * earlier screen of this computer shows it (breadcrumbs), else pushes a screen.
   */
  const openLocation = (target: Drive | null, targetSegments: string[]) => {
    const key = locationKey(target?.id ?? null, targetSegments);
    if (key === locationKey(drive?.id ?? null, segments)) {
      load(target, targetSegments);
      return;
    }
    const state = navigation.getState?.();
    const here = state ? state.routes.findIndex((r: any) => r.key === route.key) : -1;
    for (let i = here - 1; i >= 0; i--) {
      const earlier = state.routes[i];
      if (earlier.name !== 'FileBrowser' || earlier.params?.deviceId !== deviceId) break;
      if (shownLocation(earlier.params) === key) {
        navigation.pop(here - i);
        return;
      }
    }
    navigation.push('FileBrowser', {
      deviceId,
      deviceName,
      isPasswordProtected,
      initialDrive: target ?? undefined,
      initialPath: targetSegments,
    });
  };

  const handleUnlock = useCallback(
    async (password: string) => {
      setUnlocking(true);
      setUnlockError('');
      try {
        await deviceService.unlock(deviceId, password);
        setLocked(false);
      } catch (err) {
        setUnlockError(errorMessage(err, 'Incorrect password'));
      } finally {
        setUnlocking(false);
      }
    },
    [deviceId]
  );

  const openDrive = (target: Drive) => {
    if (target.status === 'detached') {
      notify('Disk not connected', `${target.name} isn’t connected to ${deviceName} right now. Connect it and try again.`);
      return;
    }
    openLocation(target, []);
  };
  const openFolder = (name: string) => openLocation(drive, [...segments, name]);

  const handleBreadcrumb = (id: string) => {
    if (id === 'home') return openLocation(null, []);
    const depth = Number(id); // breadcrumb ids are depth indexes
    return openLocation(drive, depth < 0 ? [] : segments.slice(0, depth + 1));
  };

  const breadcrumb: BreadcrumbItem[] = drive
    ? [
        { id: '-1', name: drive.name, level: 0 },
        ...segments.map((name, index) => ({ id: String(index), name, level: index + 1 })),
      ]
    : [];

  // Sort and grouping are app-wide preferences; filters apply to the open folder only
  const [sort, setSort] = useSortOrder();
  const [groupBy, setGroupBy] = useGroupBy();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const folderKey = `${drive?.id ?? ''}/${joinPath(segments)}`;
  useEffect(() => setFilters(NO_FILTERS), [folderKey]);
  const arranged = useMemo(() => arrange(entries, sort, groupBy, filters), [entries, sort, groupBy, filters]);
  const visibleEntries = arranged.visible;
  const firstEntry = visibleEntries[0]?.name; // TV: the remote starts on it
  const filtered = filtersActive(filters);

  // Files in the order shown (the viewer's previous/next follows it)
  const files = useMemo(() => visibleEntries.filter((e) => e.type === 'file'), [visibleEntries]);
  const allFileCount = useMemo(() => entries.filter((e) => e.type === 'file').length, [entries]);
  const folderCount = entries.length - allFileCount;

  // Layout (List / Icons / Thumbnails) is an app-wide preference
  const [layout, setLayout] = useFileLayout();
  const { width: windowWidth } = useWindowDimensions();
  const gridWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const columns = Math.max(2, Math.floor(gridWidth / (layout === 'thumbnails' ? 168 : 128)));
  const tileWidth = Math.floor(gridWidth / columns);

  // Thumbnails: one batch request for the folder's image links
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const tilePreview = previewSize('tile', tileWidth);
  useEffect(() => {
    if (layout !== 'thumbnails' || !drive) return;
    const images = files.filter((f) => fileKind(f.name) === 'image').map((f) => f.name);
    if (images.length === 0) return;
    let cancelled = false;
    const prefix = segments.length ? `${joinPath(segments)}/` : '';
    fileService
      .getStreamUrls(deviceId, drive.id, images.map((name) => prefix + name))
      .then((byPath) => {
        if (cancelled) return;
        if (!fileService.thumbnailsEnabled(deviceId)) return setThumbnails({}); // icons only
        const byName: Record<string, string> = {};
        // Small previews, not the originals (a folder of photos would otherwise download every full file)
        for (const [path, url] of Object.entries(byPath)) byName[path.slice(prefix.length)] = withPreview(url, tilePreview);
        setThumbnails(byName);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [layout, drive, files, segments, deviceId, tilePreview]);

  const handleDownload = useCallback(
    (fileName: string) => {
      if (!drive) return;
      const entry = entries.find((e) => e.name === fileName);
      download(drive.id, joinPath([...segments, fileName]), entry?.size);
    },
    [download, drive, segments, entries]
  );

  const handleOpenFile = useCallback(
    (fileName: string) => {
      if (!drive) return;
      // Pass the folder's files so the viewer can move to the previous/next one
      navigation.navigate('FileViewer', {
        deviceId,
        root: drive.id,
        folder: joinPath(segments),
        files: files.map((f) => ({ name: f.name, size: f.size })),
        index: Math.max(0, files.findIndex((f) => f.name === fileName)),
      });
    },
    [navigation, deviceId, drive, segments, files]
  );

  // ---- search (recursive, below the open folder) ------------------------------

  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{ result: SearchResult | null; loading: boolean; error: string | null }>({
    result: null,
    loading: false,
    error: null,
  });
  const [scope, setScope] = useState<SearchScope>('folder'); // like Explorer: the open folder first
  const [scopeMenu, setScopeMenu] = useState<{ x: number; y: number } | null>(null);
  const scopeButton = useRef<React.ComponentRef<typeof View>>(null);
  const searchTerm = query.trim();
  // Filtering the open folder is instant, so one letter is enough there
  const searching = !!drive && searchTerm.length >= (scope === 'folder' ? 1 : SEARCH_MIN_CHARS);
  const scopeName = scope === 'drive' ? drive?.name : segments[segments.length - 1] || drive?.name;

  // "This folder": filter what is already listed — no request
  const folderMatches = useMemo<SearchHit[] | null>(() => {
    if (!searching || scope !== 'folder') return null;
    const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
    return entries
      .filter((e) => words.every((w) => e.name.toLowerCase().includes(w)))
      .map((e) => ({ ...e, path: joinPath([...segments, e.name]) }));
  }, [searching, scope, searchTerm, entries, segments]);

  const openScopeMenu = () => {
    // Open at once; move under the button when its position is known
    setScopeMenu({ x: spacing.lg, y: 120 });
    (scopeButton.current as any)?.measureInWindow?.((x: number, y: number, _w: number, h: number) => {
      if (Number.isFinite(x) && Number.isFinite(y)) setScopeMenu({ x, y: y + h + 4 });
    });
  };

  // A new folder clears the search
  const here = `${drive?.id ?? ''}/${joinPath(segments)}`;
  useEffect(() => setQuery(''), [here]);

  // Search as you type (debounced; an older request is cancelled)
  useEffect(() => {
    if (!searching || !drive || scope === 'folder') {
      setSearch({ result: null, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    setSearch((current) => ({ ...current, loading: true, error: null }));
    const timer = setTimeout(() => {
      fileService
        .search(deviceId, drive.id, scope === 'drive' ? '' : joinPath(segments), searchTerm, controller.signal)
        .then((result) => setSearch({ result, loading: false, error: null }))
        .catch((err) => {
          if (controller.signal.aborted) return;
          setSearch({ result: null, loading: false, error: errorMessage(err, 'Search failed') });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, searching, here, deviceId, scope]);

  const openSearchHit = (hit: SearchHit) => {
    if (!drive) return;
    const parts = hit.path.split('/').filter(Boolean);
    if (hit.type === 'dir') {
      openLocation(drive, parts); // back returns to the results
      return;
    }
    navigation.navigate('FileViewer', {
      deviceId,
      root: drive.id,
      folder: parts.slice(0, -1).join('/'),
      files: [{ name: hit.name, size: hit.size }],
      index: 0,
    });
  };

  // ---- uploads -------------------------------------------------------------

  const [uploadMenu, setUploadMenu] = useState(false);
  const [dragging, setDragging] = useState(false);

  /** Queues files for the open folder; folder uploads recreate their sub-folders first. */
  const startUploads = useCallback(
    async (picked: PickedFile[]) => {
      if (!drive || picked.length === 0) return;
      const groups = new Map<string, PickedFile[]>();
      for (const file of picked) {
        const dir = (file.relativeDir || '').split('/').filter(Boolean).join('/');
        groups.set(dir, [...(groups.get(dir) || []), file]);
      }
      // Create each sub-folder once, parents first (an existing folder is fine)
      const made = new Set<string>();
      const created = new Set<string>(); // new (empty) folders: nothing in them can clash
      try {
        for (const dir of [...groups.keys()].sort((a, b) => a.split('/').length - b.split('/').length)) {
          const parts = dir.split('/').filter(Boolean);
          for (let i = 0; i < parts.length; i++) {
            const key = parts.slice(0, i + 1).join('/');
            if (made.has(key)) continue;
            made.add(key);
            try {
              await fileService.createFolder(deviceId, drive.id, joinPath([...segments, ...parts.slice(0, i)]), parts[i]);
              created.add(key);
            } catch (err) {
              if (errorCode(err) !== 'ALREADY_EXISTS') throw err;
            }
          }
        }
      } catch (err) {
        setStatus({ tone: 'error', text: errorMessage(err, 'Could not create the folders to upload into') });
        return;
      }
      if (made.size > 0) load(drive, segments);

      // Name clashes: ask like Windows (replace / skip / keep both, for all or per file)
      const conflicts: { file: PickedFile; info: UploadConflict }[] = [];
      for (const [dir, files] of groups) {
        const parts = [...segments, ...dir.split('/').filter(Boolean)];
        let existing: Entry[] = [];
        if (!dir) existing = entries; // the open folder is listed already
        else if (!created.has(dir)) {
          existing = await fileService.list(deviceId, drive.id, joinPath(parts)).then((l) => l.entries, () => []);
        }
        const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
        for (const file of files) {
          const clash = byName.get(file.name.toLowerCase());
          if (clash) conflicts.push({ file, info: { name: file.name, folder: [drive.name, ...parts].join(' › '), existingIsFolder: clash.type === 'dir' } });
        }
      }
      if (conflicts.length > 0) {
        const choices = await new Promise<ConflictChoice[] | null>((resolve) => setConflictPrompt({ conflicts: conflicts.map((c) => c.info), resolve }));
        setConflictPrompt(null);
        if (!choices) {
          setStatus({ tone: 'info', text: 'Upload cancelled' });
          setTimeout(() => setStatus(null), 2500);
          return;
        }
        const decided = new Map(conflicts.map((c, i) => [c.file, choices[i]]));
        for (const [dir, files] of [...groups]) {
          const kept = files
            .filter((f) => decided.get(f) !== 'skip')
            .map((f) => (decided.get(f) === 'replace' ? { ...f, replace: true } : f));
          if (kept.length) groups.set(dir, kept);
          else groups.delete(dir);
        }
        picked = [...groups.values()].flat();
        if (picked.length === 0) {
          setStatus({ tone: 'success', text: 'Nothing uploaded: every file was skipped' });
          return;
        }
      }

      for (const [dir, files] of groups) {
        const parts = [...segments, ...dir.split('/').filter(Boolean)];
        uploadManager.add(files, {
          deviceId,
          deviceName,
          root: drive.id,
          path: joinPath(parts),
          label: [drive.name, ...parts].join(' › '),
        });
      }
      // The upload panel shows progress; this just confirms (and fades)
      setStatus({ tone: 'success', text: `Uploading ${picked.length} file${picked.length > 1 ? 's' : ''} to ${segments[segments.length - 1] || drive.name}` });
    },
    [drive, segments, deviceId, deviceName, load, entries]
  );
  const [conflictPrompt, setConflictPrompt] = useState<{ conflicts: UploadConflict[]; resolve: (choices: ConflictChoice[] | null) => void } | null>(null);

  const uploadMenuDismissed = useRef<() => void>(() => {});
  const chooseUploads = async (kind: PickKind) => {
    // iOS: the picker must open after the menu has closed, or it is torn down with it
    const closing = closeModalThen(() => setUploadMenu(false));
    uploadMenuDismissed.current = closing.notify;
    await closing.done;
    try {
      let preparing = false;
      const picked = await pickUploads(kind, () => {
        preparing = true;
        setStatus({ tone: 'info', text: 'Preparing the selected files… (iPhone may take a moment, especially for videos)' });
      });
      if (preparing) setStatus(null);
      await startUploads(picked);
    } catch (err: any) {
      setStatus({ tone: 'error', text: err?.message || 'Could not open the file picker' });
    }
  };

  // Refresh the open folder when an upload into it finishes
  const location = useRef({ drive, segments, load });
  location.current = { drive, segments, load };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = uploadManager.onCompleted((item) => {
      const { drive: open, segments: here, load: reload } = location.current;
      if (!open || item.deviceId !== deviceId || item.root !== open.id || item.path !== joinPath(here)) return;
      clearTimeout(timer);
      timer = setTimeout(() => reload(open, here), 400); // several finishing together: one refresh
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [deviceId]);

  // Drag & drop files or folders onto the page (web)
  useEffect(() => {
    if (Platform.OS !== 'web' || !drive || typeof document === 'undefined') return undefined;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer) filesFromDrop(e.dataTransfer).then(startUploads);
    };
    document.addEventListener('dragenter', enter);
    document.addEventListener('dragover', over);
    document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('dragenter', enter);
      document.removeEventListener('dragover', over);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('drop', drop);
    };
  }, [drive, startUploads]);

  const openManageShares = useCallback(
    () => navigation.navigate('ManageShares', { deviceId, deviceName }),
    [navigation, deviceId, deviceName]
  );

  // Coming back from Manage shared folders: refresh the drive list (not on first open)
  const focusedOnce = useRef(false);
  const latest = useRef({ drive, locked, load });
  latest.current = { drive, locked, load };
  useFocusEffect(
    useCallback(() => {
      const { drive: current, locked: isLocked, load: reload } = latest.current;
      if (focusedOnce.current && !current && !isLocked) reload(null, []);
      focusedOnce.current = true;
    }, [])
  );

  // ---- Selection & file operations ------------------------------------------
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [prompt, setPrompt] = useState<null | { kind: 'rename' | 'mkdir'; initial: string }>(null);
  const [promptBusy, setPromptBusy] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [destinationMode, setDestinationMode] = useState<null | 'copy' | 'move'>(null);
  const [properties, setProperties] = useState<{
    visible: boolean;
    loading: boolean;
    result: PropertiesResult | null;
    error: string | null;
  }>({ visible: false, loading: false, result: null, error: null });
  const [status, setStatus] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [shareItems, setShareItems] = useState<Entry[] | null>(null);

  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setSelectionMode(false);
  }, []);

  // Android back button / TV remote Back: leave selection mode before leaving the folder
  useFocusEffect(
    useCallback(() => {
      if (!selectionMode) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        clearSelection();
        return true;
      });
      return () => subscription.remove();
    }, [selectionMode, clearSelection])
  );

  // Opening another folder clears the selection
  useEffect(() => {
    clearSelection();
  }, [drive, segments, clearSelection]);

  // Status messages fade after a few seconds (not while an operation is running)
  useEffect(() => {
    if (!status || status.tone === 'info') return undefined;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  // Web: Esc clears the selection, Ctrl/Cmd+A selects everything
  useEffect(() => {
    if (Platform.OS !== 'web' || !drive) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.key === 'Escape' && selectionMode) {
        clearSelection();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && entries.length > 0) {
        event.preventDefault();
        setSelectionMode(true);
        setSelected(new Set(entries.map((e) => e.name)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drive, selectionMode, entries, clearSelection]);

  const folderPrefix = segments.length ? `${joinPath(segments)}/` : '';
  const selectedEntries = entries.filter((e) => selected.has(e.name)); // keeps folder order
  const selectedPaths = selectedEntries.map((e) => folderPrefix + e.name);
  const locationLabel = drive ? [drive.name, ...segments].join(' › ') : '';

  const startSelection = (name?: string) => {
    setSelectionMode(true);
    setSelected(new Set(name ? [name] : []));
  };

  const toggle = (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setSelected(next);
    if (next.size === 0) setSelectionMode(false);
  };

  // Press, hold and drag over files to select them (lists and grids, touch and mouse)
  const visibleOrder = useMemo(() => visibleEntries.map((e) => e.name), [visibleEntries]);
  const drag = useDragSelect({
    order: visibleOrder,
    selected,
    onChange: (next) => {
      setSelected(next);
      if (next.size === 0) setSelectionMode(false);
    },
    onStart: () => setSelectionMode(true),
    grid: layout === 'list' ? undefined : { columns, columnWidth: tileWidth, left: spacing.lg },
    scroller: jump.scroller,
    resetKey: `${folderKey}|${layout}|${groupBy}|${columns}`,
  });
  // The last clicked item, where a Shift+click range starts (hooks must stay above the early returns)
  const anchor = useRef<string | null>(null);

  const runOperation = async <T,>(work: () => Promise<T>, success: (result: T) => string) => {
    setStatus({ tone: 'info', text: 'Working on this computer…' });
    try {
      const result = await work();
      setStatus({ tone: 'success', text: success(result) });
      clearSelection();
      setRefreshing(true);
      await load(drive, segments);
    } catch (err) {
      setStatus({ tone: 'error', text: errorMessage(err, 'The operation failed') });
    }
  };

  const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? 's' : ''}`;

  const handleDownloadSelected = () => {
    if (!drive) return;
    const selectedFiles = selectedEntries.filter((e) => e.type === 'file');
    if (selectedFiles.length === 0) {
      setStatus({ tone: 'error', text: 'Folders can’t be downloaded yet. Select files instead.' });
      return;
    }
    selectedFiles.forEach((f) => download(drive.id, folderPrefix + f.name, f.size));
    const skipped = selectedEntries.length - selectedFiles.length;
    setStatus({
      tone: 'success',
      text: `Downloading ${plural(selectedFiles.length, 'file')}${skipped ? ` (${plural(skipped, 'folder')} skipped)` : ''}`,
    });
  };

  const handleDeleteSelected = () => {
    if (!drive) return;
    const names = selectedEntries.map((e) => e.name);
    const preview = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');
    confirmAction(
      `Delete ${plural(names.length, 'item')}?`,
      `${preview} will be permanently deleted from ${deviceName}. This can’t be undone.`,
      'Delete',
      () =>
        runOperation(
          () => fileService.deleteItems(deviceId, drive.id, selectedPaths),
          (r) => `Deleted ${plural(r.deleted, 'item')}`
        )
    );
  };

  const handlePickDestination = (destination: Destination) => {
    if (!drive || !destinationMode) return;
    const mode = destinationMode;
    setDestinationMode(null);
    runOperation(
      () =>
        mode === 'copy'
          ? fileService.copyItems(deviceId, drive.id, selectedPaths, destination.root, destination.path)
          : fileService.moveItems(deviceId, drive.id, selectedPaths, destination.root, destination.path),
      (r) => `${mode === 'copy' ? 'Copied' : 'Moved'} ${plural(r.names.length, 'item')} to ${destination.label}`
    );
  };

  const handleProperties = async () => {
    if (!drive) return;
    setProperties({ visible: true, loading: true, result: null, error: null });
    try {
      const result = await fileService.getProperties(deviceId, drive.id, selectedPaths);
      setProperties({ visible: true, loading: false, result, error: null });
    } catch (err) {
      setProperties({ visible: true, loading: false, result: null, error: errorMessage(err, 'Could not read properties') });
    }
  };

  const handlePromptSubmit = async (value: string) => {
    if (!drive || !prompt) return;
    setPromptBusy(true);
    setPromptError(null);
    try {
      if (prompt.kind === 'rename') {
        const result = await fileService.rename(deviceId, drive.id, selectedPaths[0], value);
        setStatus({ tone: 'success', text: `Renamed to ${result.name}` });
      } else {
        const result = await fileService.createFolder(deviceId, drive.id, joinPath(segments), value);
        setStatus({ tone: 'success', text: `Created folder ${result.name}` });
      }
      setPrompt(null);
      clearSelection();
      setRefreshing(true);
      await load(drive, segments);
    } catch (err) {
      setPromptError(errorMessage(err, 'That didn’t work. Try another name.'));
    } finally {
      setPromptBusy(false);
    }
  };

  const selectionActions: SelectionAction[] = [
    { key: 'share', label: 'Share', icon: 'share-social-outline', onPress: () => setShareItems(selectedEntries), disabled: selected.size === 0 },
    { key: 'download', label: 'Download', icon: 'download-outline', onPress: handleDownloadSelected, disabled: selected.size === 0 },
    { key: 'copy', label: 'Copy to', icon: 'copy-outline', onPress: () => setDestinationMode('copy'), disabled: selected.size === 0 },
    { key: 'move', label: 'Move to', icon: 'arrow-redo-outline', onPress: () => setDestinationMode('move'), disabled: selected.size === 0 },
    {
      key: 'rename',
      label: 'Rename',
      icon: 'create-outline',
      onPress: () => {
        setPromptError(null);
        setPrompt({ kind: 'rename', initial: selectedEntries[0]?.name || '' });
      },
      disabled: selected.size !== 1,
    },
    { key: 'properties', label: 'Properties', icon: 'information-circle-outline', onPress: handleProperties, disabled: selected.size === 0 },
    { key: 'delete', label: 'Delete', icon: 'trash-outline', onPress: handleDeleteSelected, disabled: selected.size === 0, danger: true },
  ];

  const handleRefresh = () => {
    setRefreshing(true);
    load(drive, segments);
  };

  if (locked) {
    return (
      <Screen>
        <EmptyState
          icon="lock-closed-outline"
          title="This computer is password protected"
          message="Enter its device password to browse files."
        />
        <PasswordModal
          visible
          fileName={deviceName}
          onVerify={handleUnlock}
          onCancel={() => navigation.goBack()}
          loading={unlocking}
          error={unlockError}
        />
      </Screen>
    );
  }

  const renderDrive = ({ item }: { item: Drive }) => {
    const size = sizeSummary(item);
    const used = size.usedFraction ?? 0;
    const detached = item.status === 'detached';
    return (
      <Pressable
        hasTVPreferredFocus={isTV && item.id === drives[0]?.id}
        style={({ pressed, focused }) => [styles.driveCard, pressed && styles.pressed, detached && styles.driveDetached, tvFocusWide(focused)]}
        onPress={() => openDrive(item)}
        testID={`drive-button-${item.id}`}
      >
        <View style={styles.driveIcon}>
          <Ionicons name={storageIcon({ kind: item.kind || 'folder', removable: !!item.removable })} size={24} color={detached ? colors.textFaint : colors.primary} />
        </View>
        <View style={styles.driveInfo}>
          <View style={styles.driveTitleRow}>
            <Text style={styles.driveName} numberOfLines={1}>
              {item.name}
            </Text>
            {(item.locked || item.isPasswordProtected) && (
              <Ionicons
                name={item.locked ? 'lock-closed' : 'lock-open-outline'}
                size={14}
                color={colors.textMuted}
                testID={item.locked ? `drive-locked-${item.id}` : undefined}
              />
            )}
          </View>
          {detached ? (
            <Text style={styles.driveMeta}>Not connected</Text>
          ) : (
            <>
              {size.usedFraction !== null && (
                <View style={styles.usageTrack}>
                  <View
                    style={[
                      styles.usageFill,
                      { width: `${Math.round(used * 100)}%`, backgroundColor: used > 0.9 ? colors.danger : colors.primary },
                    ]}
                  />
                </View>
              )}
              <Text style={styles.driveMeta} testID={`drive-size-${item.id}`}>
                {size.text}
              </Text>
            </>
          )}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
      </Pressable>
    );
  };

  // In selection mode a tap toggles; a long-press starts selecting
  // Like Windows: Shift+click selects from the last clicked item (Ctrl+Shift adds the
  // range), Ctrl/Cmd+click toggles one item (anchor: see useDragSelect above)
  const selectRange = (name: string, keep: boolean) => {
    const from = anchor.current && visibleOrder.includes(anchor.current) ? anchor.current : visibleOrder[0];
    setSelectionMode(true);
    setSelected(dragSelection(visibleOrder, keep ? selected : new Set(), from, name, true));
    if (Platform.OS === 'web') window.getSelection?.()?.removeAllRanges(); // Shift+click also selects page text
  };
  const pressItem = (entry: Entry) => {
    if (drag.justDragged()) return; // the touch that ended a drag
    const keys = modifierKeys();
    if (keys.shift) return selectRange(entry.name, keys.ctrl);
    anchor.current = entry.name;
    if (keys.ctrl) {
      if (selectionMode) toggle(entry.name);
      else startSelection(entry.name);
      return;
    }
    if (selectionMode) toggle(entry.name);
    else if (entry.type === 'dir') openFolder(entry.name);
    else handleOpenFile(entry.name);
  };
  const longPressItem = (entry: Entry) => {
    if (drag.justDragged()) return; // holding to drag already selected it
    anchor.current = entry.name;
    if (selectionMode) toggle(entry.name);
    else startSelection(entry.name);
  };

  const renderTile = ({ item }: { item: Entry }) => (
    <FileTile
      entry={item}
      variant={layout === 'thumbnails' ? 'thumbnails' : 'icons'}
      width={tileWidth}
      thumbnailUrl={thumbnails[item.name]}
      preferredFocus={item.name === firstEntry}
      paused={!focused} // a file open in the viewer gets the connection; the rest load on return
      onPress={pressItem}
      onLongPress={longPressItem}
      selectionMode={selectionMode}
      selected={selected.has(item.name)}
    />
  );

  const renderEntry = ({ item }: { item: Entry }) =>
    item.type === 'dir' ? (
      <FolderItem
        folder={item}
        onPress={() => pressItem(item)}
        onLongPress={() => longPressItem(item)}
        preferredFocus={item.name === firstEntry}
        selectionMode={selectionMode}
        selected={selected.has(item.name)}
      />
    ) : (
      <FileListItem
        file={item}
        onOpen={() => pressItem(item)}
        preferredFocus={item.name === firstEntry}
        onLongPress={() => longPressItem(item)}
        onDownload={handleDownload}
        selectionMode={selectionMode}
        selected={selected.has(item.name)}
      />
    );

  const isEmpty = drive ? entries.length === 0 : drives.length === 0;
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />;

  const renderBody = () => {
    if (searching) {
      const result: SearchResult | null = folderMatches ? { results: folderMatches, truncated: false } : search.result;
      const where = scope === 'below' ? `${scopeName} and subfolders` : scopeName;
      return (
        <View style={styles.entriesCard}>
          <FlatList
            {...jump.listProps}
            data={result?.results || []}
            keyExtractor={(hit) => hit.path}
            style={styles.entriesScroll}
            testID="search-results"
            ListHeaderComponent={
              <View style={styles.searchSummary}>
                {search.loading && <ActivityIndicator size="small" color={colors.primary} />}
                <Text style={styles.searchSummaryText} testID="search-summary">
                  {search.error
                    ? search.error
                    : !result
                      ? `Searching in ${where}…`
                      : `${result.results.length}${result.truncated ? '+' : ''} result${result.results.length === 1 ? '' : 's'} for “${searchTerm}” in ${where}`}
                </Text>
              </View>
            }
            ListEmptyComponent={
              result && !search.loading ? <EmptyState icon="search-outline" title="Nothing found" message="Try another word, or search from a folder higher up." /> : undefined
            }
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            renderItem={({ item: hit }) => {
              const parent = hit.path.split('/').slice(0, -1).join(' › ');
              return (
                <Pressable
                  style={({ pressed, focused }) => [styles.searchHit, pressed && styles.pressed, tvFocus(focused)]}
                  onPress={() => openSearchHit(hit)}
                  testID={`search-hit-${hit.path}`}
                >
                  <Ionicons name={hit.type === 'dir' ? 'folder' : 'document-outline'} size={22} color={hit.type === 'dir' ? '#d97706' : colors.textMuted} />
                  <View style={styles.searchHitText}>
                    <Text style={styles.searchHitName} numberOfLines={1}>
                      {hit.name}
                    </Text>
                    <Text style={styles.searchHitPath} numberOfLines={1}>
                      {[drive?.name, parent].filter(Boolean).join(' › ')}
                      {hit.type === 'file' ? ` · ${formatFileSize(hit.size)}` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                </Pressable>
              );
            }}
          />
        </View>
      );
    }
    if (loading && !refreshing) {
      return (
        <View style={styles.centered} testID="loading-indicator">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      );
    }
    if (error) {
      return (
        <EmptyState
          icon={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
          tone={offline ? 'warning' : 'danger'}
          title={offline ? 'Computer offline' : 'Something went wrong'}
          message={error}
        >
          <Button title="Retry" icon="refresh" onPress={() => load(drive, segments)} testID="retry-button" />
          {serverUnreachable && (
            <View style={styles.serverCard}>
              <ServerSettings onChanged={() => load(drive, segments)} />
            </View>
          )}
        </EmptyState>
      );
    }
    if (isEmpty) {
      return drive ? (
        <EmptyState icon="folder-open-outline" title="This folder is empty" />
      ) : (
        <EmptyState
          icon="server-outline"
          title="Nothing is shared from this computer yet"
          message="Choose which drives and folders on this computer you want to reach from the app."
        >
          <Button title="Choose folders to share" icon="add" onPress={openManageShares} testID="empty-manage-shares" />
        </EmptyState>
      );
    }
    if (!drive) {
      return (
        <FlatList
          {...jump.listProps}
          data={drives}
          keyExtractor={(item) => item.id}
          renderItem={renderDrive}
          refreshControl={refresh}
          contentContainerStyle={styles.drivesList}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          ListHeaderComponent={
            <View style={styles.drivesHeader}>
              <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>Drives & shared folders</Text>
              <Pressable onPress={openManageShares} style={({ focused }) => [styles.manageButton, tvFocus(focused)]} testID="manage-shares-button" hitSlop={6}>
                <Ionicons name="settings-outline" size={15} color={colors.primary} />
                <Text style={styles.manageText}>Manage</Text>
              </Pressable>
            </View>
          }
        />
      );
    }
    const footer = truncated ? <Text style={styles.truncated}>Showing the first 5,000 items</Text> : undefined;
    if (filtered && visibleEntries.length === 0) {
      return (
        <EmptyState icon="funnel-outline" title="No items match the filters" message={`${entries.length} item${entries.length === 1 ? '' : 's'} hidden by the filters.`}>
          <Button title="Clear filters" icon="close" variant="secondary" onPress={() => setFilters(NO_FILTERS)} testID="empty-clear-filters" />
        </EmptyState>
      );
    }
    const sectionHeader = ({ section }: { section: { title: string; data: unknown[]; count: number } }) =>
      section.title ? (
        <View style={styles.groupHeader} testID={`group-header-${section.title}`}>
          <Text style={styles.groupTitle}>{section.title}</Text>
          <Text style={styles.groupCount}>{section.count}</Text>
          <View style={styles.groupRule} />
        </View>
      ) : null;
    if (groupBy !== 'none' && layout === 'list') {
      return (
        <GestureDetector gesture={drag.gesture}>
        <View style={styles.entriesCard} collapsable={false}>
          <SectionList
            {...jump.listProps}
            CellRendererComponent={drag.Cell}
            key="list-grouped"
            sections={arranged.sections.map((sec) => ({ ...sec, count: sec.data.length }))}
            keyExtractor={(item) => `${item.type}:${item.name}`}
            renderItem={renderEntry}
            renderSectionHeader={sectionHeader as any}
            stickySectionHeadersEnabled={false}
            refreshControl={refresh}
            style={styles.entriesScroll}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListFooterComponent={footer}
            testID="file-list"
          />
        </View>
        </GestureDetector>
      );
    }
    if (groupBy !== 'none') {
      // Grids: each group's items in rows of `columns` tiles
      const sections = arranged.sections.map((sec) => {
        const rows: Entry[][] = [];
        for (let i = 0; i < sec.data.length; i += columns) rows.push(sec.data.slice(i, i + columns));
        return { key: sec.key, title: sec.title, count: sec.data.length, data: rows };
      });
      return (
        <GestureDetector gesture={drag.gesture}>
        <View style={styles.gridFrame} collapsable={false}>
        <SectionList
          {...jump.listProps}
          CellRendererComponent={drag.Cell}
          key={`grid-grouped-${layout}-${columns}`}
          sections={sections}
          keyExtractor={(row) => row.map((e) => `${e.type}:${e.name}`).join('|')}
          renderItem={({ item: row }) => <View style={styles.gridRow}>{row.map((entry) => <React.Fragment key={`${entry.type}:${entry.name}`}>{renderTile({ item: entry })}</React.Fragment>)}</View>}
          renderSectionHeader={sectionHeader as any}
          stickySectionHeadersEnabled={false}
          refreshControl={refresh}
          contentContainerStyle={styles.grid}
          ListFooterComponent={footer}
          testID="file-grid"
        />
        </View>
        </GestureDetector>
      );
    }
    if (layout === 'list') {
      return (
        <GestureDetector gesture={drag.gesture}>
        <View style={styles.entriesCard} collapsable={false}>
          <FlatList
            {...jump.listProps}
            CellRendererComponent={drag.Cell}
            key="list"
            data={visibleEntries}
            keyExtractor={(item) => `${item.type}:${item.name}`}
            renderItem={renderEntry}
            refreshControl={refresh}
            style={styles.entriesScroll}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListFooterComponent={footer}
            testID="file-list"
          />
        </View>
        </GestureDetector>
      );
    }
    return (
      <GestureDetector gesture={drag.gesture}>
      <View style={styles.gridFrame} collapsable={false}>
      <FlatList
        {...jump.listProps}
        CellRendererComponent={drag.Cell}
        key={`grid-${layout}-${columns}`} // FlatList can't change numColumns in place
        data={visibleEntries}
        numColumns={columns}
        keyExtractor={(item) => `${item.type}:${item.name}`}
        renderItem={renderTile}
        refreshControl={refresh}
        contentContainerStyle={styles.grid}
        ListFooterComponent={footer}
        testID="file-grid"
      />
      </View>
      </GestureDetector>
    );
  };

  const summary = filtered
    ? `${visibleEntries.length} of ${entries.length} items`
    : [
        folderCount > 0 ? `${folderCount} folder${folderCount !== 1 ? 's' : ''}` : '',
        allFileCount > 0 ? `${allFileCount} file${allFileCount !== 1 ? 's' : ''}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
  const filterSummary = [
    filters.categories.map((c) => CATEGORY_LABELS[c]).join(', '),
    filters.modified !== 'any' ? DATE_LABELS[filters.modified] : '',
    filters.size !== 'any' ? SIZE_BUCKETS.find((b) => b.key === filters.size)?.label : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen>
      {/* Stays at the top while the list scrolls (on web the page itself may scroll) */}
      <View style={styles.stickyHeader}>
      {offline && (
        <View style={styles.offlineBar}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
          <Text style={styles.offlineText}>Device offline</Text>
        </View>
      )}
      {drive && <BreadcrumbNav items={breadcrumb} onNavigate={handleBreadcrumb} />}
      {drive && !error && selectionMode && (
        <SelectionBar
          count={selected.size}
          total={entries.length}
          onClose={clearSelection}
          onSelectAll={() => setSelected(new Set(visibleEntries.map((e) => e.name)))}
          actions={selectionActions}
        />
      )}
      {drive && !error && !selectionMode && (
        <View style={styles.toolbar}>
          <Text style={styles.summary} numberOfLines={1}>
            {loading ? '' : summary}
          </Text>
          <ToolbarButton
            icon="cloud-upload-outline"
            label="Upload"
            compact={windowWidth < 640}
            onPress={() => setUploadMenu(true)}
            disabled={drive.status === 'detached'}
            testID="upload-button"
          />
          <ToolbarButton
            icon="add-circle-outline"
            label="New folder"
            compact={windowWidth < 640}
            onPress={() => {
              setPromptError(null);
              setPrompt({ kind: 'mkdir', initial: '' });
            }}
            testID="new-folder-button"
          />
          <ToolbarButton
            icon="checkmark-circle-outline"
            label="Select"
            compact={windowWidth < 640}
            onPress={() => startSelection()}
            disabled={entries.length === 0}
            testID="select-button"
          />
          <ToolbarButton
            icon={filtered ? 'funnel' : 'swap-vertical-outline'}
            label={filtered ? 'Filtered' : 'Sort'}
            compact={windowWidth < 640}
            onPress={() => setArrangeOpen(true)}
            disabled={entries.length === 0}
            testID="arrange-button"
          />
          {/* TV: no pull-to-refresh with a remote */}
          {isTV && <ToolbarButton icon="refresh" label="Refresh" onPress={handleRefresh} disabled={refreshing} testID="refresh-button" />}
          <LayoutSwitcher value={layout} onChange={setLayout} />
        </View>
      )}
      {status && (
        <View
          style={[styles.status, status.tone === 'error' ? styles.statusError : status.tone === 'info' ? styles.statusInfo : styles.statusSuccess]}
          testID="status-banner"
        >
          {status.tone === 'info' ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons
              name={status.tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={status.tone === 'error' ? colors.danger : colors.success}
            />
          )}
          <Text style={styles.statusText}>{status.text}</Text>
        </View>
      )}
      {drive && !error && !selectionMode && (
        <View style={styles.searchBar}>
          <Pressable
            ref={scopeButton}
            onPress={openScopeMenu}
            style={({ pressed, focused }) => [styles.scopeButton, pressed && styles.pressed, tvFocus(focused)]}
            accessibilityLabel="Where to search"
            testID="search-scope-button"
          >
            <Ionicons name={SEARCH_SCOPES.find((o) => o.key === scope)!.icon} size={16} color={colors.primary} />
            {windowWidth >= 480 && <Text style={styles.scopeText}>{SEARCH_SCOPES.find((o) => o.key === scope)!.short}</Text>}
            <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
          </Pressable>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={scope === 'drive' ? `Search all of ${drive.name}` : `Search in ${segments[segments.length - 1] || drive.name}`}
            placeholderTextColor={colors.textFaint}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            testID="search-input"
          />
          {query ? (
            <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search" testID="search-clear">
              <Ionicons name="close-circle" size={18} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>
      )}
      {drive && !error && !selectionMode && filtered && !searching && (
        <View style={styles.filterBar} testID="filter-bar">
          <Ionicons name="funnel" size={14} color={colors.primary} />
          <Text style={styles.filterBarText} numberOfLines={1}>
            Filtered: {filterSummary}
          </Text>
          <Pressable style={({ focused }) => tvFocus(focused)} onPress={() => setFilters(NO_FILTERS)} hitSlop={8} accessibilityLabel="Clear filters" testID="filter-bar-clear">
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      </View>
      <View style={styles.body}>
        {renderBody()}
        {jump.buttons}
      </View>
      {transferOverlay}
      <UploadConflictModal conflicts={conflictPrompt?.conflicts ?? null} onDone={(choices) => conflictPrompt?.resolve(choices)} />
      <ArrangeMenu
        visible={arrangeOpen}
        sort={sort}
        onSort={setSort}
        groupBy={groupBy}
        onGroupBy={setGroupBy}
        filters={filters}
        onFilters={setFilters}
        onClose={() => setArrangeOpen(false)}
      />
      <Modal visible={!!scopeMenu} transparent animationType={MODAL_ANIMATION} onRequestClose={() => setScopeMenu(null)}>
        <Pressable focusable={!isTV} style={styles.scopeBackdrop} onPress={() => setScopeMenu(null)}>
          <View style={[styles.scopeMenu, scopeMenu ? { top: scopeMenu.y, left: scopeMenu.x } : null]} testID="search-scope-menu">
            <Text style={styles.scopeMenuTitle}>Search in</Text>
            {SEARCH_SCOPES.map((option) => (
              <Pressable
                key={option.key}
                style={({ pressed, focused }) => [styles.menuItem, pressed && styles.menuItemPressed, tvFocus(focused)]}
                onPress={() => {
                  setScope(option.key);
                  setScopeMenu(null);
                }}
                testID={`search-scope-${option.key}`}
              >
                <Ionicons name={option.icon} size={18} color={colors.text} />
                <Text style={[styles.menuText, styles.scopeOption]}>{option.label}</Text>
                {scope === option.key && <Ionicons name="checkmark" size={18} color={colors.primary} />}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <Modal
        visible={uploadMenu}
        transparent
        animationType={MODAL_ANIMATION}
        onRequestClose={() => setUploadMenu(false)}
        onDismiss={() => uploadMenuDismissed.current()}
      >
        <Pressable focusable={!isTV} style={styles.menuOverlay} onPress={() => setUploadMenu(false)}>
          <View style={styles.menu} testID="upload-menu">
            <Text style={styles.menuTitle} numberOfLines={1}>
              Upload to {segments[segments.length - 1] || drive?.name}
            </Text>
            {(
              [
                { kind: 'files', icon: 'document-outline', label: 'Files', show: true },
                { kind: 'folder', icon: 'folder-outline', label: 'Folder', show: canPickFolders },
                { kind: 'media', icon: 'images-outline', label: 'Photos & videos', show: !isTV },
              ] as const
            )
              .filter((option) => option.show)
              .map((option) => (
                <Pressable
                  key={option.kind}
                  style={({ pressed, focused }) => [styles.menuItem, pressed && styles.menuItemPressed, tvFocus(focused)]}
                  onPress={() => chooseUploads(option.kind)}
                  testID={`upload-pick-${option.kind}`}
                >
                  <Ionicons name={option.icon} size={20} color={colors.text} />
                  <Text style={styles.menuText}>{option.label}</Text>
                </Pressable>
              ))}
            {isIOSBrowser ? (
              <Text style={styles.menuHint} testID="ios-upload-hint">
                Tip: videos chosen from the Photo Library are prepared (and may be compressed) by iOS first. Choose Files → Browse to upload originals faster.
              </Text>
            ) : (
              Platform.OS === 'web' && <Text style={styles.menuHint}>Tip: drag files or folders onto the page.</Text>
            )}
          </View>
        </Pressable>
      </Modal>
      {dragging && (
        <View style={styles.dropOverlay} pointerEvents="none" testID="drop-overlay">
          <View style={styles.dropCard}>
            <Ionicons name="cloud-upload-outline" size={40} color={colors.primary} />
            <Text style={styles.dropText}>Drop to upload to {segments[segments.length - 1] || drive?.name}</Text>
          </View>
        </View>
      )}
      <PasswordModal
        visible={!!storageLock}
        fileName={storageLock?.name || ''}
        message="This storage is password protected. Enter its password to open it."
        placeholder="Storage password"
        onVerify={handleStorageUnlock}
        onCancel={() => {
          setStorageLock(null);
          setStorageUnlockError('');
        }}
        loading={storageUnlocking}
        error={storageUnlockError}
      />
      <TextPromptModal
        visible={!!prompt}
        title={prompt?.kind === 'rename' ? 'Rename' : 'New folder'}
        label="Name"
        initialValue={prompt?.initial || ''}
        confirmLabel={prompt?.kind === 'rename' ? 'Rename' : 'Create'}
        selectStem={prompt?.kind === 'rename' && selectedEntries[0]?.type === 'file'}
        loading={promptBusy}
        error={promptError}
        onSubmit={handlePromptSubmit}
        onCancel={() => setPrompt(null)}
      />
      <DestinationPickerModal
        visible={!!destinationMode}
        deviceId={deviceId}
        mode={destinationMode || 'copy'}
        itemCount={selected.size}
        initialRoot={drive}
        initialSegments={segments}
        onPick={handlePickDestination}
        onCancel={() => setDestinationMode(null)}
      />
      <ShareModal
        visible={!!shareItems}
        mode="create"
        itemsLabel={shareItems && shareItems.length === 1 ? shareItems[0].name : `${shareItems?.length || 0} items`}
        onSubmit={(options) =>
          sharingService.create(
            deviceId,
            (shareItems || []).map((e) => ({ root: drive!.id, path: folderPrefix + e.name, name: e.name, type: e.type })),
            options
          )
        }
        onClose={() => {
          setShareItems(null);
          clearSelection();
        }}
      />
      <PropertiesModal
        visible={properties.visible}
        location={locationLabel}
        result={properties.result}
        loading={properties.loading}
        error={properties.error}
        onClose={() => setProperties({ visible: false, loading: false, result: null, error: null })}
      />
    </Screen>
  );
};

interface ToolbarButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  compact?: boolean;
  disabled?: boolean;
  testID?: string;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({ icon, label, onPress, compact, disabled, testID }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    testID={testID}
    accessibilityLabel={label}
    accessibilityRole="button"
    hitSlop={4}
    style={({ pressed, focused }) => [styles.toolbarButton, pressed && styles.toolbarButtonPressed, disabled && { opacity: 0.4 }, tvFocus(focused)]}
  >
    <Ionicons name={icon} size={18} color={colors.primary} />
    {!compact && <Text style={styles.toolbarButtonText}>{label}</Text>}
  </Pressable>
);

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  toolbarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  toolbarButtonPressed: {
    backgroundColor: colors.primarySoft,
  },
  toolbarButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: colors.successSoft,
    borderColor: '#c3ebd0',
  },
  statusError: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#fbd0d0',
  },
  statusInfo: {
    backgroundColor: colors.primarySoft,
    borderColor: '#d6e2ff',
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.warningSoft,
    paddingVertical: spacing.sm,
  },
  offlineText: {
    color: colors.warning,
    fontWeight: '600',
    fontSize: 13,
  },
  drivesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  manageText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.md,
  },
  sectionTitleInline: {
    marginBottom: 0,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  groupTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  groupCount: {
    fontSize: 12,
    color: colors.textFaint,
  },
  groupRule: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  gridRow: {
    flexDirection: 'row',
  },
  gridFrame: {
    flex: 1,
  },
  serverCard: {
    width: '100%',
    maxWidth: 440,
    marginTop: spacing.lg,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  filterBarText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },
  stickyHeader: {
    backgroundColor: colors.background,
    zIndex: 5,
    ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0 } as any) : {}),
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  searchSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  scopeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: spacing.sm,
    marginRight: spacing.xs,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    height: '100%',
  },
  scopeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  scopeBackdrop: {
    flex: 1,
  },
  scopeMenu: {
    position: 'absolute',
    minWidth: 250,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    ...shadow,
  },
  scopeMenuTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  scopeOption: {
    flex: 1,
  },
  searchSummaryText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  searchHit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  searchHitText: {
    flex: 1,
    minWidth: 0,
  },
  searchHitName: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  searchHitPath: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  menu: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  menuItemPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  menuText: {
    fontSize: 15,
    color: colors.text,
  },
  menuHint: {
    fontSize: 12,
    color: colors.textFaint,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  dropOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
    borderWidth: 2,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dropCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadow,
  },
  dropText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  driveDetached: {
    opacity: 0.6,
  },
  driveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  drivesList: {
    padding: spacing.lg,
  },
  driveCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadow,
  },
  driveIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  driveInfo: {
    flex: 1,
    minWidth: 0,
  },
  driveName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  usageTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  usageFill: {
    height: '100%',
    borderRadius: 3,
  },
  driveMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 6,
  },
  // The whole list renders as one rounded card, matching the drive and device screens
  // The card frames the scrolling list (rather than being its content), so its rounded
  // corners stay visible while scrolling; it shrinks to short lists, fills the space for long ones
  entriesScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  entriesCard: {
    flexGrow: 0,
    flexShrink: 1,
    margin: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  summary: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
  },
  grid: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  separator: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: spacing.lg + 40 + spacing.md, // aligned with the text, not the icon
  },
  truncated: {
    textAlign: 'center',
    color: colors.textMuted,
    padding: spacing.md,
  },
});

export default FileBrowserScreen;
