import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { authService } from './services/auth.service';
import LoginScreen from './screens/LoginScreen';
import DeviceListScreen from './screens/DeviceListScreen';
import FileBrowserScreen from './screens/FileBrowserScreen';
import AddDeviceScreen from './screens/AddDeviceScreen';
import FileViewerScreen from './screens/FileViewerScreen';

const Stack = createStackNavigator();

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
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

  if (isLoading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#1976d2" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: true }}>
        {userToken == null ? (
          <Stack.Group screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Login" component={LoginScreen} />
          </Stack.Group>
        ) : (
          <Stack.Group>
            <Stack.Screen
              name="DeviceList"
              component={DeviceListScreen}
              options={{ title: 'My Devices' }}
            />
            <Stack.Screen
              name="FileBrowser"
              component={FileBrowserScreen}
              options={{ title: 'Files' }}
            />
            <Stack.Screen
              name="FileViewer"
              component={FileViewerScreen}
              options={{ title: 'File' }}
            />
            <Stack.Screen
              name="AddDevice"
              component={AddDeviceScreen}
              options={{ title: 'Add Device' }}
            />
          </Stack.Group>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default App;
