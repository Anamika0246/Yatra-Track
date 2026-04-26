import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { io, type Socket } from 'socket.io-client';
import Constants from 'expo-constants';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomDrawer } from '@/components/ui/bottom-drawer';
import { Collapsible } from '@/components/ui/collapsible';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiGet, API_BASE_URL, type ApiBus, type ApiRoute } from '@/lib/api';
import { useAuth, type AuthUser } from '@/lib/auth-context';

type MapsModule = typeof import('react-native-maps');

type StopRef = {
  routeId: string;
  routeName: string;
  order: number;
  name: string;
  lat: number;
  lng: number;
};

type JourneyOption = {
  busId: string;
  busNumber: string;
  etaMin: number | null;
  distToPickupKm: number | null;
};

type JourneyOptionsResponse = {
  routeId: string;
  routeName: string;
  pickupOrder: number;
  dropOrder: number;
  avgSpeedKmph: number;
  segmentKm: number;
  fare: number;
  buses: JourneyOption[];
};

type DriverBus = {
  _id: string;
  busNumber: string;
  isActive: boolean;
  routeId?: { _id: string; routeName: string };
};

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const { token: authToken, user: authUser, setAuth } = useAuth();

  const mapRef = useRef<any>(null);
  const socketRef = useRef<Socket | null>(null);
  const driverLocationSubRef = useRef<{ remove?: () => void } | null>(null);
  const trackingBusIdRef = useRef<string | null>(null);
  const mapsRef = useRef<MapsModule | null>(null);
  const [mapsReady, setMapsReady] = useState<boolean>(Platform.OS === 'web');
  const [buses, setBuses] = useState<ApiBus[]>([]);
  const [hadBusesFetchError, setHadBusesFetchError] = useState(false);
  const [routes, setRoutes] = useState<ApiRoute[]>([]);

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'user' | 'driver'>('user');
  const [authFlow, setAuthFlow] = useState<'login' | 'signup'>('login');
  const [signupName, setSignupName] = useState('');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [driverShiftBusy, setDriverShiftBusy] = useState(false);
  const [driverBuses, setDriverBuses] = useState<DriverBus[]>([]);
  const [driverBusBusy, setDriverBusBusy] = useState(false);
  const [driverSelectedBusId, setDriverSelectedBusId] = useState<string | null>(null);
  const [driverLiveBusId, setDriverLiveBusId] = useState<string | null>(null);
  const [driverAssignedBusId, setDriverAssignedBusId] = useState<string | null>(null);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [trackingBusId, setTrackingBusId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [drawerExpanded, setDrawerExpanded] = useState(false);

  const [pickupQuery, setPickupQuery] = useState('');
  const [dropQuery, setDropQuery] = useState('');
  const [pickup, setPickup] = useState<StopRef | null>(null);
  const [drop, setDrop] = useState<StopRef | null>(null);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [dropOpen, setDropOpen] = useState(false);
  const [journey, setJourney] = useState<JourneyOptionsResponse | null>(null);
  const [journeyError, setJourneyError] = useState<string | null>(null);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  const activeBusesWithCoords = useMemo(() => {
    return buses.filter((b) => {
      const lat = b.currentLocation?.lat;
      const lng = b.currentLocation?.lng;
      return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng);
    });
  }, [buses]);

  const initialRegion = useMemo(() => {
    const first = activeBusesWithCoords[0];
    const lat = userLocation?.lat ?? first?.currentLocation?.lat ?? 26.8467;
    const lng = userLocation?.lng ?? first?.currentLocation?.lng ?? 80.9462;
    return {
      latitude: lat,
      longitude: lng,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }, [activeBusesWithCoords, userLocation]);

  useEffect(() => {
    trackingBusIdRef.current = trackingBusId;
  }, [trackingBusId]);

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
    if (Platform.OS === 'web') return;
    let cancelled = false;

    async function loadUserLocation() {
      try {
        const Location = await import('expo-location');
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (cancelled) return;
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {
        // Keep UI clean.
      }
    }

    loadUserLocation();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!mapsReady) return;
    if (!userLocation) return;
    if (trackingBusId) return;
    const map = mapRef.current as any;
    if (!map || typeof map.animateToRegion !== 'function') return;

    try {
      map.animateToRegion(
        {
          latitude: userLocation.lat,
          longitude: userLocation.lng,
          latitudeDelta: 0.06,
          longitudeDelta: 0.06,
        },
        600
      );
    } catch {
      // ignore
    }
  }, [mapsReady, trackingBusId, userLocation]);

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

  useEffect(() => {
    let isMounted = true;

    async function loadRoutes() {
      try {
        const data = await apiGet<ApiRoute[]>('/api/routes');
        if (!isMounted) return;
        setRoutes(data);
      } catch {
        // Keep UI clean.
      }
    }

    loadRoutes();
    return () => {
      isMounted = false;
    };
  }, []);

  async function readErr(res: Response) {
    const text = await res.text().catch(() => '');
    try {
      const json = JSON.parse(text);
      return json?.msg || text || `Request failed (${res.status})`;
    } catch {
      return text || `Request failed (${res.status})`;
    }
  }

  async function login() {
    try {
      setLoginError(null);
      const endpoint = authMode === 'driver' ? '/api/auth/driver/login' : '/api/auth/login';
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: loginPhone.trim(), password: loginPassword }),
      });

      if (!res.ok) {
        setLoginError(await readErr(res));
        return;
      }

      const json = (await res.json()) as { token: string; user: AuthUser };
      setAuth({ token: json.token, user: json.user });
      setLoginPassword('');
      setAuthOpen(false);
    } catch {
      setLoginError('Login failed');
    }
  }

  async function signupPassenger() {
    try {
      setLoginError(null);
      const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: signupName.trim() || 'Passenger',
          phone: loginPhone.trim(),
          password: loginPassword,
          role: 'passenger',
        }),
      });

      if (!res.ok) {
        setLoginError(await readErr(res));
        return;
      }

      const json = (await res.json()) as { token: string; user: AuthUser };
      setAuth({ token: json.token, user: json.user });
      setLoginPassword('');
      setAuthOpen(false);
    } catch {
      setLoginError('Signup failed');
    }
  }

  function logout() {
    setAuth(null);
    setAuthOpen(false);
    setLoginPhone('');
    setLoginPassword('');
    setSignupName('');
    setLoginError(null);
  }

  function toggleAuthOpen() {
    setAuthOpen((v) => !v);
    setLoginError(null);
  }

  async function driverShift(action: 'start' | 'end') {
    if (!authToken) return;
    try {
      setDriverShiftBusy(true);

      if (action === 'end') {
        try {
          driverLocationSubRef.current?.remove?.();
        } catch {
          // ignore
        }
        driverLocationSubRef.current = null;
        setDriverLiveBusId(null);
      }

      const res = await fetch(`${API_BASE_URL}/api/drivers/shift/${action}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (action === 'start') {
        // If shift starts successfully, begin streaming location updates.
        const json = (await res.json().catch(() => null)) as any;
        const busId: string | undefined = json?.bus?._id;
        if (busId) {
          setDriverLiveBusId(busId);
          startDriverLocationStreaming(busId).catch(() => {
            // keep UI clean
          });
        }
      } else {
        await res.text().catch(() => '');
      }
    } finally {
      setDriverShiftBusy(false);
    }
  }

  async function loadDriverBuses() {
    if (!authToken) return;
    try {
      setDriverBusBusy(true);

      const meRes = await fetch(`${API_BASE_URL}/api/drivers/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (meRes.ok) {
        const me = (await meRes.json().catch(() => null)) as any;
        const assignedId = me?.assignedBus?._id ?? null;
        setDriverAssignedBusId(assignedId);
        setDriverSelectedBusId((prev) => prev ?? assignedId);
      }

      const res = await fetch(`${API_BASE_URL}/api/drivers/buses`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const list = (await res.json()) as DriverBus[];
      setDriverBuses(Array.isArray(list) ? list : []);
    } finally {
      setDriverBusBusy(false);
    }
  }

  async function selectDriverBus(busId: string) {
    if (!authToken) return;
    try {
      setDriverBusBusy(true);
      const res = await fetch(`${API_BASE_URL}/api/drivers/select-bus`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ busId }),
      });
      await res.text().catch(() => '');
      if (res.ok) {
        setDriverSelectedBusId(busId);
        await loadDriverBuses();
      }
    } finally {
      setDriverBusBusy(false);
    }
  }

  async function startDriverLocationStreaming(busId: string) {
    if (!authToken) return;
    if (Platform.OS === 'web') return;

    try {
      driverLocationSubRef.current?.remove?.();
    } catch {
      // ignore
    }
    driverLocationSubRef.current = null;

    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return;

    const sub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 3000,
        distanceInterval: 10,
      },
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        const socket = socketRef.current;
        if (socket && socket.connected) {
          socket.emit('update-location', { busId, lat, lng, token: authToken });
          return;
        }

        // Fallback (still updates bus, just not as realtime as sockets).
        try {
          await fetch(`${API_BASE_URL}/api/buses/${busId}/location`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify({ lat, lng }),
          });
        } catch {
          // ignore
        }
      }
    );

    driverLocationSubRef.current = sub as any;
  }

  useEffect(() => {
    if (authUser?.role !== 'driver' || !authToken) return;
    loadDriverBuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, authUser?.role]);

  const allStops = useMemo((): StopRef[] => {
    const out: StopRef[] = [];
    for (const r of routes) {
      const rid = r._id;
      const rname = r.routeName;
      for (const s of r.stops ?? []) {
        out.push({
          routeId: rid,
          routeName: rname,
          order: s.order,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
        });
      }
    }
    return out.sort((a, b) => a.routeName.localeCompare(b.routeName) || a.order - b.order);
  }, [routes]);

  const pickupOptions = useMemo(() => {
    const q = pickupQuery.trim().toLowerCase();
    if (!q) return allStops;
    return allStops.filter((s) => s.name.toLowerCase().includes(q) || s.routeName.toLowerCase().includes(q));
  }, [allStops, pickupQuery]);

  const dropOptions = useMemo(() => {
    const base = pickup
      ? allStops.filter((s) => s.routeId === pickup.routeId && s.order > pickup.order)
      : allStops;
    const q = dropQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((s) => s.name.toLowerCase().includes(q) || s.routeName.toLowerCase().includes(q));
  }, [allStops, dropQuery, pickup]);

  const selectedRouteId = pickup?.routeId ?? null;

  const selectedRoute = useMemo(() => {
    if (!selectedRouteId) return null;
    return routes.find((r) => r._id === selectedRouteId) ?? null;
  }, [routes, selectedRouteId]);

  const routeStopsSorted = useMemo(() => {
    const stops = selectedRoute?.stops ?? [];
    return stops.slice().sort((a, b) => a.order - b.order);
  }, [selectedRoute]);

  const pathCoords = useMemo(() => {
    if (!pickup) return [] as { latitude: number; longitude: number }[];
    const endOrder = drop?.order ?? pickup.order;
    const startOrder = pickup.order;
    if (!routeStopsSorted.length) {
      return [{ latitude: pickup.lat, longitude: pickup.lng }];
    }

    const startIdx = routeStopsSorted.findIndex((s) => s.order === startOrder);
    const endIdx = routeStopsSorted.findIndex((s) => s.order === endOrder);
    if (startIdx < 0 || endIdx < 0) {
      return [{ latitude: pickup.lat, longitude: pickup.lng }];
    }
    const slice = routeStopsSorted.slice(startIdx, endIdx + 1);
    return slice.map((s) => ({ latitude: s.lat, longitude: s.lng }));
  }, [drop?.order, pickup, routeStopsSorted]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!mapsReady) return;
    const map = mapRef.current as any;
    if (!map) return;

    // Auto navigate/zoom to the selected path
    if (pathCoords.length >= 2 && typeof map.fitToCoordinates === 'function') {
      try {
        map.fitToCoordinates(pathCoords, {
          edgePadding: { top: 90, right: 70, bottom: 260, left: 70 },
          animated: true,
        });
      } catch {
        // ignore
      }
    } else if (pathCoords.length === 1 && typeof map.animateToRegion === 'function') {
      try {
        map.animateToRegion(
          {
            latitude: pathCoords[0].latitude,
            longitude: pathCoords[0].longitude,
            latitudeDelta: 0.05,
            longitudeDelta: 0.05,
          },
          450
        );
      } catch {
        // ignore
      }
    }
  }, [mapsReady, pathCoords]);

  useEffect(() => {
    let cancelled = false;

    async function loadJourney() {
      if (!pickup || !drop) {
        setJourney(null);
        setJourneyError(null);
        return;
      }

      try {
        setJourneyError(null);
        const qs = new URLSearchParams({
          routeId: pickup.routeId,
          pickupOrder: String(pickup.order),
          dropOrder: String(drop.order),
        });
        const res = await fetch(`${API_BASE_URL}/api/journey/options?${qs.toString()}`);
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(text || 'Journey unavailable');
        }
        const json = (await res.json()) as JourneyOptionsResponse;
        if (cancelled) return;
        setJourney(json);
      } catch {
        if (cancelled) return;
        setJourney(null);
        setJourneyError('Journey unavailable');
      }
    }

    loadJourney();
    return () => {
      cancelled = true;
    };
  }, [pickup, drop]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const socket = io(API_BASE_URL, {
      transports: ['websocket'],
    });
    socketRef.current = socket;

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

      if (payload.busId === trackingBusIdRef.current) {
        const map = mapRef.current as any;
        if (map && typeof map.animateToRegion === 'function') {
          try {
            map.animateToRegion(
              {
                latitude: payload.lat,
                longitude: payload.lng,
                latitudeDelta: 0.03,
                longitudeDelta: 0.03,
              },
              450
            );
          } catch {
            // ignore
          }
        }
      }
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const busRoomsWanted = useMemo(() => {
    const s = new Set<string>();
    if (trackingBusId) s.add(trackingBusId);
    if (selectedBusId) s.add(selectedBusId);

    if (selectedRouteId) {
      for (const b of activeBusesWithCoords) {
        if (b.routeId?._id === selectedRouteId) s.add(b._id);
      }
    }

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      for (const b of activeBusesWithCoords) {
        const busNumber = b.busNumber?.toLowerCase() ?? '';
        const routeName = b.routeId?.routeName?.toLowerCase() ?? '';
        if (busNumber.includes(q) || routeName.includes(q)) {
          s.add(b._id);
        }
      }
    }
    if (pickup && drop && journey?.buses?.length) {
      for (const o of journey.buses) s.add(String(o.busId));
    }
    return Array.from(s);
  }, [activeBusesWithCoords, drop, journey?.buses, pickup, query, selectedBusId, selectedRouteId, trackingBusId]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    for (const id of busRoomsWanted) {
      socket.emit('join-bus', id);
    }
  }, [busRoomsWanted]);

  const selectedBus = useMemo(
    () => (selectedBusId ? buses.find((b) => b._id === selectedBusId) : null),
    [buses, selectedBusId]
  );

  const trackingBus = useMemo(
    () => (trackingBusId ? buses.find((b) => b._id === trackingBusId) : null),
    [buses, trackingBusId]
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

  const busesOnSelectedRoute = useMemo(() => {
    if (!selectedRouteId) return [] as ApiBus[];
    return activeBusesWithCoords.filter((b) => b.routeId?._id === selectedRouteId);
  }, [activeBusesWithCoords, selectedRouteId]);

  const stopsForSelected = useMemo(() => {
    const stops = selectedBus?.routeId?.stops ?? [];
    return stops.slice().sort((a, b) => a.order - b.order);
  }, [selectedBus]);

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.canvas}>
          {Platform.OS !== 'web' && (
            <View
              style={[styles.topRight, { top: Math.max(insets.top, Spacing.three), right: Spacing.three }]}
              pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={authUser ? 'Profile' : 'Login'}
                onPress={toggleAuthOpen}
                hitSlop={12}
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

          {Platform.OS !== 'web' && authOpen && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close account menu"
              onPress={() => setAuthOpen(false)}
              style={styles.authBackdrop}
            />
          )}

          {Platform.OS !== 'web' && authOpen && (
            <View
              style={[
                styles.authOverlay,
                { top: Math.max(insets.top, Spacing.three) + 52, right: Spacing.three },
              ]}>
              <ThemedView type="backgroundElement" style={[styles.authCard, { borderColor: theme.border }]}>
                <View style={styles.authTopRow}>
                  <ThemedText type="smallBold" themeColor="brand">
                    {authUser ? 'Profile' : 'Account'}
                  </ThemedText>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setAuthOpen(false)}
                    hitSlop={10}
                    style={({ pressed }) => [styles.iconClose, pressed && styles.pressed]}>
                    <SymbolView
                      name={{ ios: 'xmark', android: 'close', web: 'close' }}
                      size={16}
                      weight="bold"
                      tintColor={theme.text}
                    />
                  </Pressable>
                </View>

                {authUser ? (
                  <View style={styles.authBlock}>
                    <ThemedText type="smallBold">{authUser.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {authUser.role}
                    </ThemedText>

                    {authUser.role === 'admin' && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setAuthOpen(false);
                          router.push('/admin');
                        }}
                        style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                        <ThemedText type="smallBold" themeColor="brand">
                          Admin dashboard
                        </ThemedText>
                      </Pressable>
                    )}

                    {authUser.role === 'driver' && (
                      <View style={styles.driverActions}>
                        <Collapsible title="Select bus">
                          <View style={{ gap: Spacing.one }}>
                            <ThemedText type="small" themeColor="textSecondary">
                              Assigned: {driverAssignedBusId ? 'Yes' : 'No'}
                              {driverLiveBusId ? ` • Live: ${driverLiveBusId}` : ''}
                            </ThemedText>

                            {driverBusBusy ? (
                              <ThemedText type="small" themeColor="textSecondary">
                                Loading buses...
                              </ThemedText>
                            ) : driverBuses.length ? (
                              driverBuses.slice(0, 8).map((b) => {
                                const isSelected = (driverSelectedBusId ?? driverAssignedBusId) === b._id;
                                return (
                                  <Pressable
                                    key={b._id}
                                    accessibilityRole="button"
                                    onPress={() => selectDriverBus(b._id)}
                                    disabled={driverBusBusy}
                                    style={({ pressed }) => [
                                      styles.actionBtn,
                                      isSelected && { backgroundColor: theme.backgroundSelected },
                                      pressed && styles.pressed,
                                    ]}>
                                    <ThemedText type="smallBold" themeColor="brand">
                                      {b.busNumber}
                                      {b.routeId?.routeName ? ` • ${b.routeId.routeName}` : ''}
                                    </ThemedText>
                                  </Pressable>
                                );
                              })
                            ) : (
                              <ThemedText type="small" themeColor="textSecondary">
                                No buses available
                              </ThemedText>
                            )}

                            <Pressable
                              accessibilityRole="button"
                              onPress={loadDriverBuses}
                              disabled={driverBusBusy}
                              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                              <ThemedText type="smallBold" themeColor="brand">
                                Refresh buses
                              </ThemedText>
                            </Pressable>
                          </View>
                        </Collapsible>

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
                    {authMode === 'driver' ? (
                      <View style={{ gap: Spacing.one }}>
                        <ThemedText type="small" themeColor="textSecondary">
                          I am a driver. Enter login details below.
                        </ThemedText>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setAuthMode('user');
                            setAuthFlow('login');
                            setLoginError(null);
                          }}
                          style={({ pressed }) => [styles.clearPressable, pressed && styles.pressed]}>
                          <ThemedText type="smallBold" themeColor="brand">
                            Back to user login
                          </ThemedText>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={{ gap: Spacing.one }}>
                        <View style={styles.flowRow}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setAuthFlow('login');
                              setLoginError(null);
                            }}
                            style={({ pressed }) => [
                              styles.flowBtn,
                              { borderColor: theme.border },
                              authFlow === 'login' && { backgroundColor: theme.backgroundSelected },
                              pressed && styles.pressed,
                            ]}>
                            <ThemedText type="small">Login</ThemedText>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setAuthFlow('signup');
                              setLoginError(null);
                            }}
                            style={({ pressed }) => [
                              styles.flowBtn,
                              { borderColor: theme.border },
                              authFlow === 'signup' && { backgroundColor: theme.backgroundSelected },
                              pressed && styles.pressed,
                            ]}>
                            <ThemedText type="small">Sign up</ThemedText>
                          </Pressable>
                        </View>

                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setAuthMode('driver');
                            setAuthFlow('login');
                            setLoginError(null);
                          }}
                          style={({ pressed }) => [styles.iconClose, pressed && styles.pressed]}>
                          <ThemedText type="small" themeColor="textSecondary">
                            I am a driver
                          </ThemedText>
                        </Pressable>
                      </View>
                    )}

                    {authMode === 'user' && authFlow === 'signup' && (
                      <ThemedView
                        type="backgroundSelected"
                        style={[styles.authInputBox, { borderColor: theme.border }]}>
                        <TextInput
                          value={signupName}
                          onChangeText={setSignupName}
                          placeholder="Name"
                          placeholderTextColor={theme.textSecondary}
                          style={[styles.searchInput, { color: theme.text }]}
                        />
                      </ThemedView>
                    )}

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
                      onPress={() => {
                        if (authMode === 'user' && authFlow === 'signup') {
                          signupPassenger();
                        } else {
                          login();
                        }
                      }}
                      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                      <ThemedText type="smallBold" themeColor="brand">
                        {authMode === 'driver'
                          ? 'Driver login'
                          : authMode === 'user' && authFlow === 'signup'
                            ? 'Create account'
                            : 'Login'}
                      </ThemedText>
                    </Pressable>
                  </View>
                )}
              </ThemedView>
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
            const Polyline = (mapsRef.current as any)!.Polyline;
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
                showsUserLocation={!!userLocation}
                showsMyLocationButton>
                {activeBusesWithCoords.map((bus) => (
                  <Marker
                    key={bus._id}
                    coordinate={{
                      latitude: bus.currentLocation!.lat,
                      longitude: bus.currentLocation!.lng,
                    }}
                    onPress={() => {
                      setSelectedBusId(bus._id);
                      setTrackingBusId(bus._id);
                    }}
                    title={bus.busNumber}
                    description={bus.routeId?.routeName ?? ''}
                  >
                    <View style={[styles.busMarker, { backgroundColor: theme.brand, borderColor: theme.background }]}>
                      <ThemedText type="smallBold" themeColor="onBrand">
                        🚌
                      </ThemedText>
                    </View>
                  </Marker>
                ))}

                {pathCoords.length >= 2 && Polyline ? (
                  <Polyline
                    coordinates={pathCoords}
                    strokeColor={theme.brand}
                    strokeWidth={4}
                  />
                ) : null}

                {pickup ? (
                  <Marker
                    key="pickup"
                    coordinate={{ latitude: pickup.lat, longitude: pickup.lng }}
                    title={`Pickup: ${pickup.name}`}
                    pinColor={theme.accent}
                  />
                ) : null}

                {drop ? (
                  <Marker
                    key="drop"
                    coordinate={{ latitude: drop.lat, longitude: drop.lng }}
                    title={`Drop: ${drop.name}`}
                    pinColor={theme.text}
                  />
                ) : null}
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
              <ThemedView type="backgroundElement" style={styles.drawer}>
                <ScrollView
                  style={styles.drawerScroll}
                  contentContainerStyle={styles.drawerScrollContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled">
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
                    Backend not reachable. Start backend on Wi‑Fi.
                  </ThemedText>
                )}

                <ThemedText type="small" themeColor="textSecondary" style={styles.helperText}>
                  1) Pick up  •  2) Drop  •  3) See buses & ETA
                </ThemedText>

                <ThemedView type="backgroundSelected" style={[styles.searchBox, { borderColor: theme.border }]}>
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search bus number or route"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.searchInput, { color: theme.text }]}
                  />
                </ThemedView>

                <View style={styles.section}>
                  <Collapsible
                    title="Pick up"
                    open={pickupOpen}
                    onOpenChange={(open) => {
                      setPickupOpen(open);
                      if (open) setDropOpen(false);
                    }}>
                    <ThemedView
                      type="backgroundSelected"
                      style={[styles.authInputBox, { borderColor: theme.border }]}>
                      <TextInput
                        value={pickupQuery}
                        onChangeText={setPickupQuery}
                        placeholder="Search pickup stop"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.searchInput, { color: theme.text }]}
                      />
                    </ThemedView>
                    <View style={styles.choiceList}>
                      {pickupOptions.slice(0, 12).map((s) => (
                        <Pressable
                          key={`p-${s.routeId}-${s.order}`}
                          accessibilityRole="button"
                          onPress={() => {
                            setPickup(s);
                            setDrop(null);
                            setPickupQuery('');
                            setDropQuery('');
                            setPickupOpen(false);
                            setDropOpen(false);
                            setDrawerExpanded(true);
                          }}
                          style={({ pressed }) => [styles.choiceRow, pressed && styles.pressed]}>
                          <View style={styles.choiceLeft}>
                            <ThemedText type="smallBold">{s.name}</ThemedText>
                            <ThemedText type="small" themeColor="textSecondary">
                              {s.routeName}
                            </ThemedText>
                          </View>
                          <ThemedText type="small" themeColor="brand">
                            Select
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </Collapsible>
                </View>

                <View style={styles.section}>
                  <Collapsible
                    title="Drop"
                    open={dropOpen}
                    onOpenChange={(open) => {
                      setDropOpen(open);
                      if (open) setPickupOpen(false);
                    }}>
                    <ThemedView
                      type="backgroundSelected"
                      style={[styles.authInputBox, { borderColor: theme.border }]}>
                      <TextInput
                        value={dropQuery}
                        onChangeText={setDropQuery}
                        placeholder={pickup ? 'Search drop stop' : 'Select pickup first'}
                        placeholderTextColor={theme.textSecondary}
                        editable={!!pickup}
                        style={[styles.searchInput, { color: theme.text }]}
                      />
                    </ThemedView>
                    <View style={styles.choiceList}>
                      {dropOptions.slice(0, 12).map((s) => (
                        <Pressable
                          key={`d-${s.routeId}-${s.order}`}
                          accessibilityRole="button"
                          onPress={() => {
                            if (pickup && s.routeId !== pickup.routeId) return;
                            setDrop(s);
                            setDropQuery('');
                            setDropOpen(false);
                            setDrawerExpanded(true);
                          }}
                          disabled={!!pickup && s.routeId !== pickup.routeId}
                          style={({ pressed }) => [styles.choiceRow, pressed && styles.pressed]}>
                          <View style={styles.choiceLeft}>
                            <ThemedText type="smallBold">{s.name}</ThemedText>
                            <ThemedText type="small" themeColor="textSecondary">
                              {s.routeName}
                            </ThemedText>
                          </View>
                          <ThemedText type="small" themeColor="brand">
                            Select
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </Collapsible>
                </View>

                {(pickup || drop) && (
                  <ThemedView type="backgroundSelected" style={[styles.selectedCard, { borderColor: theme.border }]}>
                    <View style={styles.selectedRow}>
                      <View style={styles.selectedMeta}>
                        <ThemedText type="smallBold">
                          {pickup ? `Pickup: ${pickup.name}` : 'Pickup: —'}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {drop ? `Drop: ${drop.name}` : 'Drop: —'}
                        </ThemedText>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setPickup(null);
                          setDrop(null);
                          setJourney(null);
                          setJourneyError(null);
                          setPickupOpen(false);
                          setDropOpen(false);
                        }}
                        style={({ pressed }) => [styles.clearPressable, pressed && styles.pressed]}>
                        <ThemedText type="smallBold" themeColor="brand">
                          Clear
                        </ThemedText>
                      </Pressable>
                    </View>

                    {!!selectedRouteId && (
                      <ThemedText type="small" themeColor="textSecondary">
                        Route: {pickup?.routeName}
                      </ThemedText>
                    )}

                    {pickup && drop && (
                      <View style={{ gap: Spacing.half }}>
                        <ThemedText type="small" themeColor="textSecondary">
                          Live buses on this route: {busesOnSelectedRoute.length}
                        </ThemedText>
                        {journey ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            Approx fare: ₹{journey.fare} • Segment: {journey.segmentKm} km • Speed: {journey.avgSpeedKmph} km/h
                          </ThemedText>
                        ) : journeyError ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            {journeyError}
                          </ThemedText>
                        ) : null}
                      </View>
                    )}
                  </ThemedView>
                )}

                <ThemedView
                  type="backgroundSelected"
                  style={[styles.busList, { borderColor: theme.border, borderWidth: 1 }]}>
                  {pickup && drop && journey ? (
                    journey.buses.length === 0 ? (
                      <View style={[styles.busRow, { paddingVertical: Spacing.two }]}> 
                        <ThemedText type="small" themeColor="textSecondary">
                          No active buses on this route
                        </ThemedText>
                      </View>
                    ) : (
                      journey.buses.map((opt) => (
                        <Pressable
                          key={opt.busId}
                          accessibilityRole="button"
                          onPress={() => {
                            setSelectedBusId(opt.busId);
                            setTrackingBusId(opt.busId);
                          }}
                          style={({ pressed }) => [styles.busRow, pressed && styles.pressed]}>
                          <View style={styles.busRowLeft}>
                            <ThemedText type="smallBold">{opt.busNumber}</ThemedText>
                            <ThemedText type="small" themeColor="textSecondary">
                              {opt.etaMin === null
                                ? 'ETA unavailable'
                                : opt.etaMin === 0
                                  ? 'Arriving now'
                                  : `ETA: ${opt.etaMin} min`}
                            </ThemedText>
                          </View>
                          <ThemedText type="smallBold" themeColor="brand">
                            Track
                          </ThemedText>
                        </Pressable>
                      ))
                    )
                  ) : filteredBuses.length === 0 ? (
                    <View style={[styles.busRow, { paddingVertical: Spacing.two }]}>
                      <ThemedText type="small" themeColor="textSecondary">
                        No buses
                      </ThemedText>
                    </View>
                  ) : (
                    filteredBuses.map((bus) => (
                      <Pressable
                        key={bus._id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedBusId(bus._id);
                          setTrackingBusId(bus._id);
                        }}
                        style={({ pressed }) => [styles.busRow, pressed && styles.pressed]}>
                        <View style={styles.busRowLeft}>
                          <ThemedText type="smallBold">{bus.busNumber}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {bus.routeId?.routeName ?? 'No route'}
                          </ThemedText>
                        </View>
                        <ThemedText type="smallBold" themeColor="brand">
                          View
                        </ThemedText>
                      </Pressable>
                    ))
                  )}
                </ThemedView>

                {trackingBus ? (
                  <ThemedView type="backgroundSelected" style={[styles.selectedCard, { borderColor: theme.border }]}>
                    <View style={styles.selectedRow}>
                      <View style={styles.selectedMeta}>
                        <ThemedText type="smallBold">Tracking: {trackingBus.busNumber}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {trackingBus.routeId?.routeName ?? 'No route'}
                        </ThemedText>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setTrackingBusId(null)}
                        style={({ pressed }) => [styles.clearPressable, pressed && styles.pressed]}>
                        <ThemedText type="smallBold" themeColor="brand">
                          Stop
                        </ThemedText>
                      </Pressable>
                    </View>
                  </ThemedView>
                ) : null}

                {selectedBus ? (
                  <ThemedView type="backgroundSelected" style={[styles.selectedCard, { borderColor: theme.border }]}>
                    <View style={styles.selectedRow}>
                      <View style={styles.selectedMeta}>
                        <ThemedText type="smallBold">{selectedBus.busNumber}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {selectedBus.routeId?.routeName ?? 'No route'}
                        </ThemedText>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setSelectedBusId(null)}
                        style={({ pressed }) => [styles.clearPressable, pressed && styles.pressed]}>
                        <ThemedText type="smallBold" themeColor="brand">
                          Close
                        </ThemedText>
                      </Pressable>
                    </View>

                    {stopsForSelected.length > 0 && (
                      <View style={styles.stopsPreview}>
                        {stopsForSelected.slice(0, 5).map((s) => (
                          <View key={`${selectedBus._id}-${s.order}`} style={styles.stopRow}>
                            <ThemedView type="accent" style={styles.stopIndex}>
                              <ThemedText type="smallBold" themeColor="onAccent">
                                {s.order}
                              </ThemedText>
                            </ThemedView>
                            <ThemedText type="small">{s.name}</ThemedText>
                          </View>
                        ))}
                      </View>
                    )}
                  </ThemedView>
                ) : null}

                <View style={{ height: Spacing.five }} />
                </ScrollView>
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
  authOverlay: {
    position: 'absolute',
    zIndex: 60,
    width: 300,
    maxWidth: '92%',
  },
  authBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 55,
  },
  authCard: {
    borderWidth: 1,
    borderRadius: Spacing.four,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  authTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconClose: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: 999,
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
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  drawerScroll: {
    flex: 1,
  },
  drawerScrollContent: {
    paddingTop: Spacing.one,
  },
  drawerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  helperText: {
    marginTop: Spacing.two,
  },
  section: {
    marginTop: Spacing.three,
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
  modeRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  modeBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  flowBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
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
  choiceList: {
    marginTop: Spacing.two,
    gap: Spacing.one,
  },
  choiceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
    borderRadius: Spacing.three,
  },
  choiceLeft: {
    flex: 1,
    gap: Spacing.half,
    paddingRight: Spacing.two,
  },
  countPill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
  searchBox: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    marginTop: Spacing.two,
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
  busMarker: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  pressed: {
    opacity: 0.75,
  },
});
