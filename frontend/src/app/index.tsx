import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { io, type Socket } from 'socket.io-client';
import Constants from 'expo-constants';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomDrawer } from '@/components/ui/bottom-drawer';
import { Collapsible } from '@/components/ui/collapsible';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiGet, API_BASE_URL, type ApiBus } from '@/lib/api';

type MapsModule = typeof import('react-native-maps');

type AuthUser = {
  id: string;
  name: string;
  role: 'passenger' | 'driver' | 'admin';
  phone?: string;
};

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const mapRef = useRef<any>(null);
  const socketRef = useRef<Socket | null>(null);
  const mapsRef = useRef<MapsModule | null>(null);
  const [mapsReady, setMapsReady] = useState<boolean>(Platform.OS === 'web');
  const [buses, setBuses] = useState<ApiBus[]>([]);
  const [hadBusesFetchError, setHadBusesFetchError] = useState(false);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [driverShiftBusy, setDriverShiftBusy] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [authPanelOpen, setAuthPanelOpen] = useState(false);

  const activeBusesWithCoords = useMemo(() => {
    return buses.filter((b) => {
      const lat = b.currentLocation?.lat;
      const lng = b.currentLocation?.lng;
      return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng);
    });
  }, [buses]);

  const initialRegion = useMemo(() => {
    const first = activeBusesWithCoords[0];
    const lat = first?.currentLocation?.lat ?? 26.8467;
    const lng = first?.currentLocation?.lng ?? 80.9462;
    return {
      latitude: lat,
      longitude: lng,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }, [activeBusesWithCoords]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    // Expo Go can't run react-native-maps (native module isn't included), so don't even try.
    // This avoids the red-screen crash: RNMapsAirModule could not be found.
    if ((Constants as any).executionEnvironment === 'storeClient') {
      mapsRef.current = null;
      setMapsReady(false);
      return;
    }

    let cancelled = false;

    try {
      // In Expo Go, react-native-maps native modules are not available.
      // We load it dynamically so the app can show a clean fallback UI instead of crashing.
      import('react-native-maps')
        .then((mod) => {
          if (cancelled) return;
          const MapView = (mod as any).default ?? (mod as any).MapView;
          const Marker = (mod as any).Marker;
          if (!MapView || !Marker) {
            mapsRef.current = null;
            setMapsReady(false);
            return;
          }

          mapsRef.current = mod;
          setMapsReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          mapsRef.current = null;
          setMapsReady(false);
        });
    } catch {
      mapsRef.current = null;
      setMapsReady(false);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadActiveBuses() {
      try {
        const data = await apiGet<ApiBus[]>('/api/buses/active');
        if (!isMounted) return;
        setBuses(data);
        setHadBusesFetchError(false);
      } catch {
        if (!isMounted) return;
        setHadBusesFetchError(true);
      }
    }

    loadActiveBuses();
    const pollId = setInterval(loadActiveBuses, 15_000);

    return () => {
      isMounted = false;
      clearInterval(pollId);
    };
  }, []);

  async function login() {
    try {
      setLoginError(null);
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: loginPhone.trim(), password: loginPassword }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        setLoginError(text || 'Login failed');
        return;
      }

      const json = (await res.json()) as { token: string; user: AuthUser };
      setAuthToken(json.token);
      setAuthUser(json.user);
      setLoginPassword('');
    } catch {
      setLoginError('Login failed');
    }
  }

  function logout() {
    setAuthToken(null);
    setAuthUser(null);
    setLoginPhone('');
    setLoginPassword('');
    setLoginError(null);
  }

  function openAuth() {
    setDrawerExpanded(true);
    setAuthPanelOpen(true);
  }

  async function driverShift(action: 'start' | 'end') {
    if (!authToken) return;
    try {
      setDriverShiftBusy(true);
      const res = await fetch(`${API_BASE_URL}/api/drivers/shift/${action}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      // Even if shift fails, keep UI simple (no noisy error UI).
      await res.text().catch(() => '');
    } finally {
      setDriverShiftBusy(false);
    }
  }

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!mapsReady) return;

    const socket = io(API_BASE_URL, {
      transports: ['websocket'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      for (const bus of buses) {
        socket.emit('join-bus', bus._id);
      }
    });

    socket.on('bus-location-update', (payload: { busId: string; lat: number; lng: number; updatedAt?: number }) => {
      setBuses((prev) =>
        prev.map((b) =>
          b._id === payload.busId
            ? {
                ...b,
                currentLocation: { lat: payload.lat, lng: payload.lng, updatedAt: payload.updatedAt },
              }
            : b
        )
      );
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buses.length]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    for (const bus of buses) {
      socket.emit('join-bus', bus._id);
    }
  }, [buses]);

  const selectedBus = useMemo(
    () => (selectedBusId ? buses.find((b) => b._id === selectedBusId) : null),
    [buses, selectedBusId]
  );

  const filteredBuses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeBusesWithCoords;
    return activeBusesWithCoords.filter((b) => {
      const busNumber = b.busNumber?.toLowerCase() ?? '';
      const routeName = b.routeId?.routeName?.toLowerCase() ?? '';
      return busNumber.includes(q) || routeName.includes(q);
    });
  }, [activeBusesWithCoords, query]);

  const stopsForSelected = useMemo(() => {
    const stops = selectedBus?.routeId?.stops ?? [];
    return stops.slice().sort((a, b) => a.order - b.order);
  }, [selectedBus]);

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.canvas}>
          {Platform.OS !== 'web' && (
            <View style={[styles.topRight, { top: Spacing.three, right: Spacing.three }]}
              pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={authUser ? 'Profile' : 'Login'}
                onPress={openAuth}
                style={({ pressed }) => [
                  styles.topIconBtn,
                  { borderColor: theme.border },
                  pressed && styles.pressed,
                ]}>
                <ThemedView type="backgroundElement" style={styles.topIconInner}>
                  <SymbolView
                    name={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }}
                    size={22}
                    weight="bold"
                    tintColor={theme.brand}
                  />
                </ThemedView>
              </Pressable>
            </View>
          )}
          {Platform.OS === 'web' && (
            <ThemedView style={styles.webFallback}>
              <ThemedText type="subtitle" themeColor="brand">
                यात्रा Track
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.webFallbackText}>
                Live map is available on Android/iOS.
              </ThemedText>
            </ThemedView>
          )}

          {Platform.OS !== 'web' && mapsReady && mapsRef.current && (() => {
            const MapView = (mapsRef.current as any)!.default ?? (mapsRef.current as any)!.MapView;
            const Marker = (mapsRef.current as any)!.Marker;
            const PROVIDER_GOOGLE = (mapsRef.current as any)!.PROVIDER_GOOGLE;

            if (!MapView || !Marker) return null;

            return (
              <MapView
                ref={(r: any) => {
                  mapRef.current = r;
                }}
                provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
                style={StyleSheet.absoluteFill}
                initialRegion={initialRegion}
                showsUserLocation={false}
                showsMyLocationButton={false}>
                {activeBusesWithCoords.map((bus) => (
                  <Marker
                    key={bus._id}
                    coordinate={{
                      latitude: bus.currentLocation!.lat,
                      longitude: bus.currentLocation!.lng,
                    }}
                    onPress={() => {
                      setSelectedBusId(bus._id);
                    }}
                    title={bus.busNumber}
                    description={bus.routeId?.routeName ?? ''}
                    pinColor={theme.brand}
                  />
                ))}
              </MapView>
            );
          })()}

          {Platform.OS !== 'web' && !mapsReady && (
            <ThemedView style={styles.webFallback}>
              <ThemedText type="subtitle" themeColor="brand">
                Map requires development build
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.webFallbackText}>
                This feature needs a dev build (Expo Go doesn’t include native maps).
              </ThemedText>
            </ThemedView>
          )}

          {Platform.OS !== 'web' && (
            <BottomDrawer
              collapsedHeight={132}
              expandedHeight={undefined}
              expanded={drawerExpanded}
              onExpandedChange={setDrawerExpanded}>
              <ThemedView type="backgroundElement" style={[styles.drawer, { borderColor: theme.border }]}>
                <View style={styles.drawerHeaderRow}>
                  <ThemedText type="smallBold" themeColor="brand">
                    Journey
                  </ThemedText>
                  <ThemedView type="accent" style={styles.countPill}>
                    <ThemedText type="smallBold" themeColor="onAccent">
                      {activeBusesWithCoords.length} live
                    </ThemedText>
                  </ThemedView>
                </View>

                {activeBusesWithCoords.length === 0 && hadBusesFetchError && (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.helperText}>
                    Backend not reachable. Start backend on Wi‑Fi and run seed.
                  </ThemedText>
                )}

                <View style={styles.section}>
                  <Collapsible
                    title={authUser ? 'Profile' : 'Login'}
                    open={authPanelOpen}
                    onOpenChange={setAuthPanelOpen}>
                    {authUser ? (
                      <View style={styles.authBlock}>
                        <ThemedText type="smallBold">{authUser.name}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {authUser.role}
                        </ThemedText>

                        {authUser.role === 'driver' && (
                          <View style={styles.driverActions}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => driverShift('start')}
                              disabled={driverShiftBusy}
                              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                              <ThemedText type="smallBold" themeColor="brand">
                                Start shift
                              </ThemedText>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => driverShift('end')}
                              disabled={driverShiftBusy}
                              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                              <ThemedText type="smallBold" themeColor="brand">
                                End shift
                              </ThemedText>
                            </Pressable>
                          </View>
                        )}

                        <Pressable
                          accessibilityRole="button"
                          onPress={logout}
                          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                          <ThemedText type="smallBold" themeColor="brand">
                            Logout
                          </ThemedText>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.authBlock}>
                        <ThemedView type="backgroundSelected" style={[styles.authInputBox, { borderColor: theme.border }]}>
                          <TextInput
                            value={loginPhone}
                            onChangeText={setLoginPhone}
                            placeholder="Phone"
                            placeholderTextColor={theme.textSecondary}
                            keyboardType="phone-pad"
                            style={[styles.searchInput, { color: theme.text }]}
                          />
                        </ThemedView>
                        <ThemedView type="backgroundSelected" style={[styles.authInputBox, { borderColor: theme.border }]}>
                          <TextInput
                            value={loginPassword}
                            onChangeText={setLoginPassword}
                            placeholder="Password"
                            placeholderTextColor={theme.textSecondary}
                            secureTextEntry
                            style={[styles.searchInput, { color: theme.text }]}
                          />
                        </ThemedView>
                        {loginError ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            {loginError}
                          </ThemedText>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          onPress={login}
                          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                          <ThemedText type="smallBold" themeColor="brand">
                            Login
                          </ThemedText>
                        </Pressable>
                      </View>
                    )}
                  </Collapsible>
                </View>

                <ThemedView type="backgroundSelected" style={[styles.searchBox, { borderColor: theme.border }]}>
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search bus number or route"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.searchInput, { color: theme.text }]}
                  />
                </ThemedView>

                {selectedBus ? (
                  <ThemedView type="backgroundSelected" style={[styles.selectedCard, { borderColor: theme.border }]}>
                    <View style={styles.selectedRow}>
                      <View style={styles.selectedMeta}>
                        <ThemedText type="smallBold">{selectedBus.busNumber}</ThemedText>
                        {!!selectedBus.routeId?.routeName && (
                          <ThemedText type="small" themeColor="textSecondary">
                            {selectedBus.routeId.routeName}
                          </ThemedText>
                        )}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setSelectedBusId(null)}
                        style={({ pressed }) => [styles.clearPressable, pressed && styles.pressed]}>
                        <ThemedText type="smallBold" themeColor="brand">
                          Clear
                        </ThemedText>
                      </Pressable>
                    </View>

                    {stopsForSelected.length > 0 && (
                      <View style={styles.stopsPreview}>
                        {stopsForSelected.slice(0, 6).map((s) => (
                          <View key={`${selectedBus._id}-${s.order}`} style={styles.stopRow}>
                            <ThemedView type="backgroundElement" style={styles.stopIndex}>
                              <ThemedText type="smallBold" themeColor="brand">
                                {s.order}
                              </ThemedText>
                            </ThemedView>
                            <ThemedText type="small">{s.name}</ThemedText>
                          </View>
                        ))}
                        {stopsForSelected.length > 6 && (
                          <ThemedText type="small" themeColor="textSecondary">
                            +{stopsForSelected.length - 6} more stops
                          </ThemedText>
                        )}
                      </View>
                    )}
                  </ThemedView>
                ) : (
                  <View style={styles.busList}>
                    {filteredBuses.slice(0, 10).map((bus) => (
                      <Pressable
                        key={bus._id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedBusId(bus._id);
                          if (mapRef.current?.animateToRegion) {
                            mapRef.current.animateToRegion(
                              {
                                latitude: bus.currentLocation!.lat,
                                longitude: bus.currentLocation!.lng,
                                latitudeDelta: 0.02,
                                longitudeDelta: 0.02,
                              },
                              250
                            );
                          }
                        }}
                        style={({ pressed }) => [styles.busRow, pressed && styles.pressed]}>
                        <View style={styles.busRowLeft}>
                          <ThemedText type="smallBold">{bus.busNumber}</ThemedText>
                          {!!bus.routeId?.routeName && (
                            <ThemedText type="small" themeColor="textSecondary">
                              {bus.routeId.routeName}
                            </ThemedText>
                          )}
                        </View>
                        <ThemedText type="small" themeColor="brand">
                          View
                        </ThemedText>
                      </Pressable>
                    ))}
                  </View>
                )}

                <View style={{ height: Math.max(insets.bottom, Spacing.three) }} />
              </ThemedView>
            </BottomDrawer>
          )}
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  canvas: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  topRight: {
    position: 'absolute',
    zIndex: 50,
  },
  topIconBtn: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  topIconInner: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.five,
    gap: Spacing.two,
  },
  webFallbackText: {
    textAlign: 'center',
  },
  drawer: {
    flex: 1,
    borderWidth: 1,
  },
  drawerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  helperText: {
    marginTop: Spacing.two,
    marginHorizontal: Spacing.four,
  },
  section: {
    marginTop: Spacing.three,
    marginHorizontal: Spacing.four,
  },
  authBlock: {
    gap: Spacing.two,
  },
  authInputBox: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  driverActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  actionBtn: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  countPill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
  searchBox: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    marginHorizontal: Spacing.four,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  searchInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  selectedCard: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  selectedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  selectedMeta: {
    flex: 1,
    gap: Spacing.half,
  },
  clearPressable: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  stopsPreview: {
    gap: Spacing.two,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  stopIndex: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busList: {
    marginTop: Spacing.three,
    marginHorizontal: Spacing.four,
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
  busRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  busRowLeft: {
    flex: 1,
    gap: Spacing.half,
    paddingRight: Spacing.two,
  },
  pressed: {
    opacity: 0.75,
  },
});
