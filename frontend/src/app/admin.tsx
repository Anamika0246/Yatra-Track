import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { API_BASE_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

type AdminRoute = {
  _id: string;
  city?: string;
  routeName: string;
  fare?: number;
  frequency?: number;
  stops?: { name: string; lat: number; lng: number; order: number }[];
};

type AdminBus = {
  _id: string;
  busNumber: string;
  city?: string;
  isActive: boolean;
  routeId?: { _id: string; routeName: string; city?: string };
  driverId?: { _id: string; name?: string; phone?: string };
};

type AdminDriver = {
  _id: string;
  name: string;
  phone: string;
  licenseNumber?: string;
  isVerified: boolean;
  assignedBus?: { _id: string; busNumber: string; city?: string };
};

export default function AdminScreen() {
  const theme = useTheme();

  const { token, user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const authHeader = useMemo(() => ({ Authorization: `Bearer ${token || ''}` }), [token]);

  const [routes, setRoutes] = useState<AdminRoute[]>([]);
  const [buses, setBuses] = useState<AdminBus[]>([]);
  const [drivers, setDrivers] = useState<AdminDriver[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteCity, setNewRouteCity] = useState('');
  const [newRouteFare, setNewRouteFare] = useState('');

  const [newBusNumber, setNewBusNumber] = useState('');
  const [newBusCity, setNewBusCity] = useState('');
  const [newBusRouteId, setNewBusRouteId] = useState('');

  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('');
  const [newDriverLicense, setNewDriverLicense] = useState('');
  const [newDriverPassword, setNewDriverPassword] = useState('');

  const [assignDriverPhone, setAssignDriverPhone] = useState('');
  const [assignBusId, setAssignBusId] = useState('');

  async function readErr(res: Response) {
    const text = await res.text().catch(() => '');
    try {
      const json = JSON.parse(text);
      return json?.msg || text || `Request failed (${res.status})`;
    } catch {
      return text || `Request failed (${res.status})`;
    }
  }

  function guardAdmin() {
    if (!token || !isAdmin) {
      setError('Admin access required. Login with: 9999999999 / admin123');
      return false;
    }
    return true;
  }

  async function loadAll() {
    if (!guardAdmin()) return;
    setError(null);

    try {
      const [routesRes, busesRes, driversRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/admin/routes`, { headers: authHeader }),
        fetch(`${API_BASE_URL}/api/admin/buses`, { headers: authHeader }),
        fetch(`${API_BASE_URL}/api/admin/drivers`, { headers: authHeader }),
      ]);

      if (!routesRes.ok || !busesRes.ok || !driversRes.ok) {
        const text = (await readErr(routesRes)) || (await readErr(busesRes)) || (await readErr(driversRes));
        throw new Error(text || 'Unauthorized');
      }

      setRoutes((await routesRes.json()) as AdminRoute[]);
      setBuses((await busesRes.json()) as AdminBus[]);
      setDrivers((await driversRes.json()) as AdminDriver[]);
    } catch (e: any) {
      setError(e?.message || 'Failed to load');
    }
  }

  async function createRoute() {
    if (!guardAdmin()) return;
    try {
      setError(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/routes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          routeName: newRouteName.trim(),
          city: newRouteCity.trim(),
          fare: Number(newRouteFare) || 0,
          stops: [],
          frequency: 0,
        }),
      });
      if (!res.ok) throw new Error(await readErr(res));
      setNewRouteName('');
      setNewRouteCity('');
      setNewRouteFare('');
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Create route failed');
    }
  }

  async function createBus() {
    if (!guardAdmin()) return;
    try {
      setError(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/buses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          busNumber: newBusNumber.trim(),
          city: newBusCity.trim(),
          routeId: newBusRouteId.trim() || null,
        }),
      });
      if (!res.ok) throw new Error(await readErr(res));
      setNewBusNumber('');
      setNewBusCity('');
      setNewBusRouteId('');
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Create bus failed');
    }
  }

  async function createDriver() {
    if (!guardAdmin()) return;
    try {
      setError(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/drivers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          name: newDriverName.trim(),
          phone: newDriverPhone.trim(),
          licenseNumber: newDriverLicense.trim(),
          password: newDriverPassword,
          isVerified: true,
        }),
      });
      if (!res.ok) throw new Error(await readErr(res));
      setNewDriverName('');
      setNewDriverPhone('');
      setNewDriverLicense('');
      setNewDriverPassword('');
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Create driver failed');
    }
  }

  async function assignBus() {
    if (!guardAdmin()) return;
    try {
      setError(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/drivers/assign-bus-by-phone`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ phone: assignDriverPhone.trim(), busId: assignBusId.trim() }),
      });
      if (!res.ok) throw new Error(await readErr(res));
      setAssignDriverPhone('');
      setAssignBusId('');
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Assign failed');
    }
  }

  useEffect(() => {
    if (isAdmin && token) {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, isAdmin]);

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
            <View style={styles.headerRow}>
              <ThemedText type="subtitle" themeColor="brand">
                Superadmin
              </ThemedText>
              {Platform.OS !== 'web' ? (
                <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.btn}>
                  <ThemedText type="smallBold" themeColor="brand">
                    Back
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>

            {!isAdmin ? (
              <ThemedText type="small" themeColor="textSecondary">
                Admin access required. Login with: 9999999999 / admin123
              </ThemedText>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Logged in as: {user?.name}
              </ThemedText>
            )}

            {error ? (
              <ThemedText type="small" themeColor="textSecondary">
                {error}
              </ThemedText>
            ) : null}

            <View style={styles.row}>
              <Pressable accessibilityRole="button" onPress={loadAll} style={styles.btn} disabled={!isAdmin}>
                <ThemedText type="smallBold" themeColor="brand">
                  Refresh
                </ThemedText>
              </Pressable>
            </View>
          </ThemedView>

        <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
          <ThemedText type="smallBold" themeColor="brand">
            Add Route
          </ThemedText>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newRouteName}
              onChangeText={setNewRouteName}
              placeholder="Route name"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newRouteCity}
              onChangeText={setNewRouteCity}
              placeholder="City (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newRouteFare}
              onChangeText={setNewRouteFare}
              placeholder="Fare (e.g. 15)"
              placeholderTextColor={theme.textSecondary}
              keyboardType="numeric"
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <Pressable accessibilityRole="button" onPress={createRoute} style={styles.btn} disabled={!isAdmin}>
            <ThemedText type="smallBold" themeColor="brand">
              Create Route
            </ThemedText>
          </Pressable>
        </ThemedView>

        <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
          <ThemedText type="smallBold" themeColor="brand">
            Add Bus
          </ThemedText>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newBusNumber}
              onChangeText={setNewBusNumber}
              placeholder="Bus number (unique)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newBusCity}
              onChangeText={setNewBusCity}
              placeholder="City (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newBusRouteId}
              onChangeText={setNewBusRouteId}
              placeholder="RouteId (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
              autoCapitalize="none"
            />
          </ThemedView>
          <Pressable accessibilityRole="button" onPress={createBus} style={styles.btn} disabled={!isAdmin}>
            <ThemedText type="smallBold" themeColor="brand">
              Create Bus
            </ThemedText>
          </Pressable>
        </ThemedView>

        <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
          <ThemedText type="smallBold" themeColor="brand">
            Add Driver
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Set a password here; driver will use it to login.
          </ThemedText>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newDriverName}
              onChangeText={setNewDriverName}
              placeholder="Driver name"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newDriverPhone}
              onChangeText={setNewDriverPhone}
              placeholder="Phone"
              placeholderTextColor={theme.textSecondary}
              keyboardType="phone-pad"
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newDriverLicense}
              onChangeText={setNewDriverLicense}
              placeholder="License (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={newDriverPassword}
              onChangeText={setNewDriverPassword}
              placeholder="Password (min 4 chars)"
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <Pressable accessibilityRole="button" onPress={createDriver} style={styles.btn} disabled={!isAdmin}>
            <ThemedText type="smallBold" themeColor="brand">
              Create Driver
            </ThemedText>
          </Pressable>
        </ThemedView>

        <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
          <ThemedText type="smallBold" themeColor="brand">
            Assign Bus to Driver (by phone)
          </ThemedText>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={assignDriverPhone}
              onChangeText={setAssignDriverPhone}
              placeholder="Driver phone"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <ThemedView type="backgroundSelected" style={[styles.inputBox, { borderColor: theme.border }]}>
            <TextInput
              value={assignBusId}
              onChangeText={setAssignBusId}
              placeholder="Bus ID or number (e.g. KA59-1234)"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              style={[styles.input, { color: theme.text }]}
            />
          </ThemedView>
          <Pressable accessibilityRole="button" onPress={assignBus} style={styles.btn} disabled={!isAdmin}>
            <ThemedText type="smallBold" themeColor="brand">
              Assign
            </ThemedText>
          </Pressable>
        </ThemedView>

        <ThemedView style={[styles.card, { borderColor: theme.border }]} type="backgroundElement">
          <ThemedText type="smallBold" themeColor="brand">
            Current Data (admin-created)
          </ThemedText>

          <ThemedText type="small" themeColor="textSecondary">
            Routes: {routes.length} • Buses: {buses.length} • Drivers: {drivers.length}
          </ThemedText>

          <View style={{ gap: Spacing.one }}>
            {routes.slice(0, 5).map((r) => (
              <ThemedText key={r._id} type="small" themeColor="textSecondary">
                Route: {r.routeName} (₹{r.fare ?? 0})
              </ThemedText>
            ))}
            {buses.slice(0, 5).map((b) => (
              <ThemedText key={b._id} type="small" themeColor="textSecondary">
                Bus: {b.busNumber} • {b.isActive ? 'LIVE' : 'off'}
              </ThemedText>
            ))}
            {drivers.slice(0, 5).map((d) => (
              <ThemedText key={d._id} type="small" themeColor="textSecondary">
                Driver: {d.name} • {d.assignedBus?.busNumber ?? 'no bus'}
              </ThemedText>
            ))}
          </View>
        </ThemedView>

          <View style={{ height: Spacing.five }} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four },
  scroll: { flex: 1 },
  scrollContent: { gap: Spacing.three },
  card: {
    borderWidth: 1,
    borderRadius: Spacing.four,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  inputBox: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  input: { fontSize: 14, paddingVertical: 0 },
  btn: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
});
