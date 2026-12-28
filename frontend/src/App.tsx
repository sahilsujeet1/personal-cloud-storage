import React, { useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, AppState, Platform, View, StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef, LinkingOptions } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { authService } from './services/auth.service';
import { loadServerUrl } from './services/api';
import { learnLanAddresses, startServerRoute } from './services/serverRoute';
import LoginScreen from './screens/LoginScreen';
import DeviceListScreen from './screens/DeviceListScreen';
import FileBrowserScreen from './screens/FileBrowserScreen';
import AddDeviceScreen from './screens/AddDeviceScreen';
import FileViewerScreen from './screens/FileViewerScreen';
import ManageSharesScreen from './screens/ManageSharesScreen';
import SharedViewScreen from './screens/SharedViewScreen';
import SharedLinksScreen from './screens/SharedLinksScreen';
import UploadsScreen from './screens/UploadsScreen';
import { UploadPanel } from './components/UploadPanel';
import { HeaderActions } from './components/HeaderActions';
import { takePendingShare } from './state/pendingShare';
import { colors } from './theme';
import { isTV } from './tv';

/**
 * Web: keep the app exactly the window's height. Expo's page template lets the
 * page grow and scroll (min-height + overflow auto), which scrolled the top bar
 * away and let tall content (portrait videos) push controls off screen. With a
 * fixed height, lists and pages scroll inside the app instead.
 */
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('pcs-viewport-fit')) {
  const style = document.createElement('style');
  style.id = 'pcs-viewport-fit';
  style.textContent = `
    html, body, #root { height: 100%; min-height: 0; }
    body { overflow: hidden; overscroll-behavior: none; }
    #root { display: flex; flex-direction: column; overflow: hidden; }
  `;
  document.head.appendChild(style);
}

const Stack = createStackNavigator();

/** Browser tab title: "PCS - My Devices", "PCS - <computer>", "PCS - <folder>", "PCS - <file>". */
const PAGE_NAMES: Record<string, string> = { DeviceList: 'My Devices', Login: 'Sign in', FileViewer: 'Viewer' };
const documentTitle = {
  formatter: (options: Record<string, any> | undefined, route: { name: string } | undefined) => {
    // Screens can name the page more precisely than their header (e.g. the open folder)
    const page = options?.tabTitle || (route && PAGE_NAMES[route.name]) || options?.title || route?.name;
    return page ? `PCS - ${page}` : 'PCS';
  },
};
const navigationRef = createNavigationContainerRef<any>();

// Full-screen black viewer: no header, no padding (it keeps its own controls clear of the system bars)
const VIEWER_OPTIONS = { headerShown: false, cardStyle: { backgroundColor: '#000' } };

/**
 * Share links: /s/<token> on web, pcs://s/<token> in the apps.
 * Only the share page gets a URL; other screens keep "/" so long route params
 * (file lists etc.) never end up in the address bar.
 */
const linking: LinkingOptions<any> = {
  prefixes: ['pcs://'],
  config: { screens: { SharedView: 's/:token' } },
  getPathFromState: (state: any) => {
    let route = state?.routes?.[state.index ?? state.routes.length - 1];
    while (route?.state) route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
    if (route?.name === 'SharedView' && route.params?.token) return `/s/${route.params.token}`;
    // Viewing a shared file keeps the share's address, so a refresh returns to the share
    if (route?.name === 'FileViewer' && route.params?.share?.token) return `/s/${route.params.share.token}`;
    return '/';
  },
};

const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.primary, background: colors.background, card: colors.surface, border: colors.border, text: colors.text },
};

const screenOptions = {
  headerShown: true,
  // Web: one header above the screens. In 'screen' mode React Navigation lets each page
  // grow and the document scroll (so the header scrolled away); 'float' keeps every
  // screen at the window's height and its lists scroll inside it.
  headerMode: (Platform.OS === 'web' ? 'float' : 'screen') as 'float' | 'screen',
  headerStyle: {
    backgroundColor: colors.surface,
    elevation: 0,
    shadowOpacity: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitleStyle: { fontSize: 17, fontWeight: '600' as const, color: colors.text },
  headerTintColor: colors.primary,
  headerBackButtonDisplayMode: 'minimal' as const,
  cardStyle: { backgroundColor: colors.background },
};

/**
 * The stack, keeping every screen clear of the system bars: the header handles the top;
 * the bottom (Android navigation buttons, iPhone home indicator) and the sides (landscape)
 * are padded here. Screens without a header handle their own insets.
 */
const SafeStack: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useSafeAreaInsets();
  const options = useMemo(
    () => ({
      ...screenOptions,
      cardStyle: { ...screenOptions.cardStyle, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
    }),
    [insets.bottom, insets.left, insets.right]
  );
  return (
    <Stack.Navigator screenOptions={options} screenLayout={isTV ? TVScreenLayout : undefined}>
      {children}
    </Stack.Navigator>
  );
};

/**
 * TV: ← / → stay inside the screen's content. Otherwise the remote's focus search can
 * jump from the end of a row to a header button (e.g. Sign out) and OK would press it.
 * ↑ still reaches the header.
 */
const TVScreenLayout = ({ children }: { children: React.ReactNode }) => (
  <View style={styles.root} trapFocusLeft trapFocusRight testID="tv-screen-trap">
    {children}
  </View>
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
});

const App: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [returnToShare, setReturnToShare] = useState<string | null>(null);

  // Runs after the signed-in screens have mounted (navigating earlier would happen in
  // the signed-out navigator, which is then replaced and lands on My Devices)
  useEffect(() => {
    if (!userToken || !returnToShare || !navigationRef.isReady()) return;
    navigationRef.navigate('SharedView', { token: returnToShare, signedIn: true });
    setReturnToShare(null);
  }, [userToken, returnToShare]);

  // Back in front (app, or browser tab): end a web session whose hour is up
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void authService.checkExpiry();
    });
    return () => subscription.remove();
  }, []);

  // Signed in: learn the server's local-network addresses (to connect directly on the same Wi-Fi)
  useEffect(() => {
    if (userToken) void learnLanAddresses();
  }, [userToken]);

  useEffect(() => {
    // Sign-in, sign-up, sign-out and expired sessions all flow through here
    const unsubscribe = authService.onSessionChange((token) => {
      setUserToken(token);
      // Came from a share link that needed sign-in: go back to it once signed in
      if (token) setReturnToShare(takePendingShare());
    });

    const bootstrapAsync = async () => {
      try {
        await loadServerUrl(); // the server chosen on the sign-in screen
        void startServerRoute(); // direct on the same Wi-Fi when possible, else that address
        const token = await authService.getStoredToken();
        let restored = token && (await authService.isTokenValid()) ? token : null;
        // Ended while the app was closed: phone apps renew; the web signs in again
        if (token && !restored) restored = await authService.refreshToken().catch(() => null);
        if (token && !restored) await authService.logout('expired');
        setUserToken(restored);
        if (restored) authService.watchExpiry();
      } catch (e) {
        console.error('Failed to restore token:', e);
        setUserToken(null);
      } finally {
        setIsLoading(false);
      }
    };

    bootstrapAsync();
    return unsubscribe;
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <NavigationContainer theme={navigationTheme} linking={linking} ref={navigationRef} documentTitle={documentTitle}>
            <SafeStack>
              {userToken == null ? (
                <Stack.Group>
                  <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
                  <Stack.Screen name="SharedView" component={SharedViewScreen} options={{ title: 'Shared with you' }} />
                  <Stack.Screen name="FileViewer" component={FileViewerScreen} options={VIEWER_OPTIONS} />
                </Stack.Group>
              ) : (
                <Stack.Group
                  screenOptions={({ navigation, route }) => ({
                    // Uploads, Shared, Sign out on every screen (a dropdown on phones)
                    headerRight: () => <HeaderActions navigation={navigation} routeName={route.name} />,
                  })}
                >
                  <Stack.Screen name="DeviceList" component={DeviceListScreen} options={{ title: 'PCS' }} />
                  <Stack.Screen name="FileBrowser" component={FileBrowserScreen} options={{ title: 'Files' }} />
                  <Stack.Screen name="FileViewer" component={FileViewerScreen} options={VIEWER_OPTIONS} />
                  <Stack.Screen name="AddDevice" component={AddDeviceScreen} options={{ title: 'Add Device' }} />
                  <Stack.Screen name="ManageShares" component={ManageSharesScreen} options={{ title: 'Shared folders' }} />
                  <Stack.Screen name="SharedLinks" component={SharedLinksScreen} options={{ title: 'Shared links' }} />
                  <Stack.Screen name="Uploads" component={UploadsScreen} options={{ title: 'Uploads' }} />
                  <Stack.Screen
                    name="SharedView"
                    component={SharedViewScreen}
                    options={{ title: 'Shared' }}
                    initialParams={{ signedIn: true }}
                  />
                </Stack.Group>
              )}
            </SafeStack>
          </NavigationContainer>
        )}
        {!isLoading && userToken != null && (
          <UploadPanel onOpenHistory={() => navigationRef.isReady() && navigationRef.navigate('Uploads')} />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

export default App;
