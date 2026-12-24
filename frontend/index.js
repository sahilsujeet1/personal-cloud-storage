// Must be imported first on Android/iOS (gesture handling for swipe, pinch-zoom and navigation)
import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import App from './src/App';

registerRootComponent(App);
