jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({
    navigate: jest.fn(),
    reset: jest.fn(),
    goBack: jest.fn(),
    setOptions: jest.fn(),
  })),
  useRoute: jest.fn(() => ({
    params: {},
  })),
  useFocusEffect: jest.fn(),
  useIsFocused: jest.fn(() => true),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(),
  getItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
}));

// Native modules: replaced with light stand-ins so screens render under Jest
jest.mock('expo-video', () => {
  const React = require('react');
  const { View } = require('react-native');
  const player = { play: jest.fn(), pause: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) };
  return {
    useVideoPlayer: jest.fn((_source, setup) => {
      if (setup) setup(player);
      return player;
    }),
    VideoView: (props) => React.createElement(View, { testID: 'expo-video-view', ...props }),
  };
});

jest.mock('expo-audio', () => ({ setAudioModeAsync: jest.fn(() => Promise.resolve()) }));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { WebView: (props) => React.createElement(View, props) };
});

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  createDownloadResumable: jest.fn(),
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
  readAsStringAsync: jest.fn(() => Promise.resolve('')),
  getInfoAsync: jest.fn(() => Promise.resolve({ exists: true, size: 0 })),
}));

// The new file API: File(uri).open() → a handle that reads bytes at its offset (filled with 7s)
jest.mock('expo-file-system', () => {
  class FileHandle {
    constructor(uri) {
      this.uri = uri;
      this.offset = 0;
    }
    async readBytes(length) {
      FileHandle.reads.push({ uri: this.uri, offset: this.offset, length });
      this.offset += length;
      return new Uint8Array(length).fill(7);
    }
    close() {}
  }
  FileHandle.reads = [];
  class File {
    constructor(uri) {
      this.uri = uri;
    }
    open() {
      return new FileHandle(this.uri);
    }
  }
  return { File, FileHandle };
});

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { All: 'All', Images: 'Images', Videos: 'Videos' },
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
  requestMediaLibraryPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  launchImageLibraryAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: null })),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(() => Promise.resolve({ canceled: true, assets: null })),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  shareAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// Icon fonts can't load under Jest; render the icon name as text instead
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...props }) => React.createElement(Text, { ...props, accessibilityLabel: props.accessibilityLabel }, `[${name}]`);
  Icon.glyphMap = {};
  return { Ionicons: Icon };
});

// The default 1 s wait is too tight on a busy machine (first renders load icon fonts etc.)
require('@testing-library/react-native').configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

// Gesture Handler 3 requires GestureHandlerRootView above every GestureDetector (App.tsx
// has it); screens rendered on their own in tests just render their children
jest.mock('react-native-gesture-handler', () => {
  const actual = jest.requireActual('react-native-gesture-handler');
  return { ...actual, GestureDetector: ({ children }) => children };
});

jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));

// Pickers open as soon as a menu closes (no wait for the iOS Modal dismissal in tests)
require('./src/utils/afterModal').modalTiming.closeMs = 0;
