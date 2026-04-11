import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const expoConfig = config as ExpoConfig;

  // IMPORTANT: Do not hard-code secrets here.
  // Provide the key via EAS Secrets or your local env:
  // EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=<your key>
  const googleMapsApiKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;

  if (!googleMapsApiKey) return expoConfig;

  return {
    ...expoConfig,
    android: {
      ...expoConfig.android,
      config: {
        ...(expoConfig.android?.config ?? {}),
        googleMaps: {
          ...((expoConfig.android?.config as any)?.googleMaps ?? {}),
          apiKey: googleMapsApiKey,
        },
      },
    },
    ios: {
      ...expoConfig.ios,
      config: {
        ...(expoConfig.ios?.config ?? {}),
        googleMapsApiKey,
      },
    },
  } as ExpoConfig;
};
