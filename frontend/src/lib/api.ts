import { Platform } from 'react-native';
import Constants from 'expo-constants';

export type ApiBus = {
  _id: string;
  busNumber: string;
  isActive: boolean;
  currentLocation?: {
    lat: number;
    lng: number;
    updatedAt?: string | number;
  };
  routeId?: {
    _id: string;
    routeName: string;
    stops?: { name: string; lat: number; lng: number; order: number }[];
  };
};

export type ApiRoute = {
  _id: string;
  routeName: string;
  fare?: number;
  frequency?: number;
  stops?: { name: string; lat: number; lng: number; order: number }[];
};

function tryGetDevMachineHost(): string | null {
  if (!__DEV__) return null;
  if (Platform.OS === 'web') return null;

  // Common sources across Expo environments
  const maybeHostUri =
    (Constants.expoConfig as any)?.hostUri ??
    (Constants as any)?.manifest?.debuggerHost ??
    (Constants as any)?.manifest2?.extra?.expoClient?.hostUri;

  if (typeof maybeHostUri !== 'string' || !maybeHostUri.trim()) return null;

  try {
    const uri = maybeHostUri.includes('://') ? maybeHostUri : `http://${maybeHostUri}`;
    const url = new URL(uri);
    return url.hostname || null;
  } catch {
    return null;
  }
}

function getApiBaseUrl() {
  // Set this in your shell or .env as: EXPO_PUBLIC_API_URL=http://<ip>:<port>
  // Example (Android emulator): http://10.0.2.2:5000
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && typeof fromEnv === 'string') return fromEnv.replace(/\/$/, '');

  // Physical devices can't reach your dev machine via localhost.
  // In dev, infer the machine IP from the Expo host and assume backend runs on :5000.
  const inferredHost = tryGetDevMachineHost();
  if (inferredHost) return `http://${inferredHost}:5000`;

  return 'http://localhost:5000';
}

export const API_BASE_URL = getApiBaseUrl();

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}
