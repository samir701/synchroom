import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  DarkTheme,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomDock, type BottomNavTab } from './src/components/BottomDock';
import { ActiveSessionProvider, useActiveSession } from './src/contexts/ActiveSessionContext';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { RealtimeProvider } from './src/contexts/RealtimeContext';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { RoomScreen } from './src/screens/RoomScreen';
import { colors } from './src/theme';

export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  Dashboard: { section?: 'home' | 'rooms'; openCreate?: number } | undefined;
  Room: { roomCode: string; initialTab?: 'queue' | 'search' | 'members' };
  Profile: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.cardSolid,
    text: colors.text,
    primary: colors.primary,
    border: colors.border,
  },
};

function AppNavigator() {
  const { isAuthenticated, loading } = useAuth();
  const { room: activeRoom, isInPipMode } = useActiveSession();
  const navRef = useNavigationContainerRef<RootStackParamList>();
  const [currentRoute, setCurrentRoute] = useState<string>('Dashboard');
  const [activeTab, setActiveTab] = useState<BottomNavTab>('home');

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator color={colors.primarySoft} size="large" />
      </View>
    );
  }

  const showBottomDock =
    isAuthenticated &&
    !isInPipMode &&
    (currentRoute === 'Dashboard' || currentRoute === 'Profile');

  function syncRoute() {
    const name = navRef.getCurrentRoute()?.name;
    if (!name) return;
    setCurrentRoute(name);
    if (name === 'Profile') setActiveTab('settings');
    else if (name === 'Dashboard') {
      setActiveTab((prev) => (prev === 'rooms' ? 'rooms' : 'home'));
    }
  }

  function handleOpenActiveRoom(initialTab?: 'queue' | 'search' | 'members') {
    if (!activeRoom || !navRef.isReady()) return;
    navRef.navigate('Room', { roomCode: activeRoom.code, initialTab });
  }

  return (
    <View style={styles.shell}>
      <NavigationContainer
        ref={navRef}
        theme={navTheme}
        onReady={syncRoute}
        onStateChange={syncRoute}
      >
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            animation: 'fade_from_bottom',
            animationDuration: 240,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          {isAuthenticated ? (
            <>
              <Stack.Screen name="Dashboard" component={DashboardScreen} />
              <Stack.Screen
                name="Room"
                component={RoomScreen}
                options={{ animation: 'slide_from_right', animationDuration: 260 }}
              />
              <Stack.Screen
                name="Profile"
                component={ProfileScreen}
                options={{ animation: 'slide_from_bottom', animationDuration: 240 }}
              />
            </>
          ) : (
            <>
              <Stack.Screen name="Login" component={LoginScreen} />
              <Stack.Screen
                name="Register"
                component={RegisterScreen}
                options={{ animation: 'slide_from_right', animationDuration: 240 }}
              />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>

      {showBottomDock ? (
        <BottomDock
          currentRoute={currentRoute}
          activeTab={activeTab}
          onSelectHome={() => {
            setActiveTab('home');
            if (navRef.isReady()) {
              navRef.navigate('Dashboard', { section: 'home' });
            }
          }}
          onSelectRooms={() => {
            setActiveTab('rooms');
            if (navRef.isReady()) {
              navRef.navigate('Dashboard', { section: 'rooms' });
            }
          }}
          onPressCenter={() => {
            if (activeRoom) {
              handleOpenActiveRoom();
            } else if (navRef.isReady()) {
              setActiveTab('home');
              navRef.navigate('Dashboard', { openCreate: Date.now() });
            }
          }}
          onSelectSearch={() => {
            if (activeRoom) {
              handleOpenActiveRoom('search');
            } else {
              Alert.alert(
                'Join or Create a Room',
                'Open a listening room first to search and queue tracks from YouTube.',
              );
            }
          }}
          onSelectSettings={() => {
            setActiveTab('settings');
            if (navRef.isReady()) {
              navRef.navigate('Profile');
            }
          }}
          onOpenActiveRoom={() => handleOpenActiveRoom()}
        />
      ) : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RealtimeProvider>
          <ActiveSessionProvider>
            <StatusBar style="light" />
            <AppNavigator />
          </ActiveSessionProvider>
        </RealtimeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.bg },
  loader: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
