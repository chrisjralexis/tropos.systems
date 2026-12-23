import { ModeBanner } from './src/components/ModeBanner';
import { OfflineBanner } from './src/components/live';
import { installCrashReporting } from './src/data/device';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts as useArchivoFonts,
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
} from '@expo-google-fonts/archivo';
import {
  useFonts as useMonoFonts,
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';

import { AppStateProvider, useApp } from './src/state/AppState';
import BottomNav from './src/components/BottomNav';
import { ScreenFrame } from './src/components/ScreenFrame';
import ReceiptSheet from './src/components/ReceiptSheet';
import DeclinedSheet from './src/components/DeclinedSheet';
import ScenarioSwitcher from './src/components/ScenarioSwitcher';
import WelcomeScreen from './src/screens/WelcomeScreen';
import SignInScreen from './src/screens/SignInScreen';
import VehicleScreen from './src/screens/VehicleScreen';
import HomeScreen from './src/screens/HomeScreen';
import MapScreen from './src/screens/MapScreen';
import StationScreen from './src/screens/StationScreen';
import ScanScreen from './src/screens/ScanScreen';
import SessionScreen from './src/screens/SessionScreen';
import CompleteScreen from './src/screens/CompleteScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import AccountScreen from './src/screens/AccountScreen';
import WalletScreen from './src/screens/WalletScreen';
import TopupScreen from './src/screens/TopupScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import RewardsScreen from './src/screens/RewardsScreen';
import GarageScreen from './src/screens/GarageScreen';
import HomeChargeScreen from './src/screens/HomeChargeScreen';
import IssueScreen from './src/screens/IssueScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import ConnectScreen from './src/screens/ConnectScreen';
import ConsentScreen from './src/screens/ConsentScreen';
import MyEvScreen from './src/screens/MyEvScreen';
import AnalyticsScreen from './src/screens/AnalyticsScreen';
import PermissionsScreen from './src/screens/PermissionsScreen';
import PrivacyScreen from './src/screens/PrivacyScreen';
import DevicesScreen from './src/screens/DevicesScreen';
import DirectionsScreen from './src/screens/DirectionsScreen';

SplashScreen.preventAutoHideAsync().catch(() => {});
installCrashReporting();

// The tab bar is hidden on the task flows (onboarding, charging, and the
// connect/consent/report journeys) and shown everywhere else.
const NAV_SCREENS = new Set([
  'home',
  'map',
  'station',
  'history',
  'account',
  'wallet',
  'rewards',
  'garage',
  'homecharge',
  'notifications',
  'ev',
  'analytics',
  'permissions',
  'privacy',
  'sessions',
  'directions',
  'reports',
]);
const DARK_SCREENS = new Set(['welcome', 'scan', 'session']);

function Root() {
  const { screen, live, liveDriver, goBack } = useApp();

  const ScreenComponent = {
    welcome: WelcomeScreen,
    signin: SignInScreen,
    vehicle: VehicleScreen,
    home: HomeScreen,
    map: MapScreen,
    station: StationScreen,
    scan: ScanScreen,
    session: SessionScreen,
    complete: CompleteScreen,
    history: HistoryScreen,
    account: AccountScreen,
    wallet: WalletScreen,
    topup: TopupScreen,
    notifications: NotificationsScreen,
    rewards: RewardsScreen,
    garage: GarageScreen,
    homecharge: HomeChargeScreen,
    issue: IssueScreen,
    reports: ReportsScreen,
    connect: ConnectScreen,
    consent: ConsentScreen,
    ev: MyEvScreen,
    analytics: AnalyticsScreen,
    permissions: PermissionsScreen,
    privacy: PrivacyScreen,
    sessions: DevicesScreen,
    directions: DirectionsScreen,
  }[screen];

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={DARK_SCREENS.has(screen) ? 'light' : 'dark'} />
      <ScreenFrame screen={screen} goBack={goBack}>
        <ScreenComponent />
      </ScreenFrame>
      {NAV_SCREENS.has(screen) && <BottomNav />}
      <ReceiptSheet />
      <DeclinedSheet />
      {/* One connectivity notice, only above the tab bar: never over a task screen's primary action (Stop,
          Start, Save). Task screens show their own connection state; the Map shows the offline list banner. */}
      {live && NAV_SCREENS.has(screen) && !(screen === 'map' && (liveDriver.sitesCachedAt || liveDriver.sitesUnavailable)) && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 84 }}>
          <OfflineBanner />
        </View>
      )}
      <ModeBanner />
      {__DEV__ && <ScenarioSwitcher />}
    </View>
  );
}

export default function App() {
  const [archivoLoaded] = useArchivoFonts({
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
  });
  const [monoLoaded] = useMonoFonts({
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });
  const [ready, setReady] = useState(false);

  const fontsReady = archivoLoaded && monoLoaded;

  useEffect(() => {
    if (fontsReady) setReady(true);
  }, [fontsReady]);

  const onLayout = useCallback(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider onLayout={onLayout}>
      <AppStateProvider>
        <Root />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
