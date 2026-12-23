import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { authService } from './services/auth.service';
import LoginScreen from './screens/LoginScreen';
import DeviceListScreen from './screens/DeviceListScreen';
import FileBrowserScreen from './screens/FileBrowserScreen';
import AddDeviceScreen from './screens/AddDeviceScreen';
import FileViewerScreen from './screens/FileViewerScreen';
import ManageSharesScreen from './screens/ManageSharesScreen';
import { colors } from './theme';

const Stack = createStackNavigator();

const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.primary, background: colors.background, card: colors.surface, border: colors.border, text: colors.text },
};

const screenOptions = {
  headerShown: true,
  headerStyle: {
    backgroundColor: colors.surface,
    elevation: 0,
    shadowOpacity: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitleStyle: { fontSize: 17, fontWeight: '600' as const, color: colors.text },
  headerTintColor: colors.primary,
  headerBackTitleVisible: false,
  cardStyle: { backgroundColor: colors.background },
};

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

  useEffect(() => {
    // Sign-in, sign-up, sign-out and expired sessions all flow through here
    const unsubscribe = authService.onSessionChange(setUserToken);

    const bootstrapAsync = async () => {
      try {
        const token = await authService.getStoredToken();
        const isValid = token ? await authService.isTokenValid() : false;
        setUserToken(token && isValid ? token : null);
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
          <NavigationContainer theme={navigationTheme}>
            <Stack.Navigator screenOptions={screenOptions}>
              {userToken == null ? (
                <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
              ) : (
                <Stack.Group>
                  <Stack.Screen name="DeviceList" component={DeviceListScreen} options={{ title: 'PCS' }} />
                  <Stack.Screen name="FileBrowser" component={FileBrowserScreen} options={{ title: 'Files' }} />
                  <Stack.Screen name="FileViewer" component={FileViewerScreen} options={{ headerShown: false }} />
                  <Stack.Screen name="AddDevice" component={AddDeviceScreen} options={{ title: 'Add Device' }} />
                  <Stack.Screen name="ManageShares" component={ManageSharesScreen} options={{ title: 'Shared folders' }} />
                </Stack.Group>
              )}
            </Stack.Navigator>
          </NavigationContainer>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

export default App;
