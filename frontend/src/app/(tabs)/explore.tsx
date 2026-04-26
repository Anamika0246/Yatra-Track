import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Collapsible } from '@/components/ui/collapsible';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiGet, type ApiRoute } from '@/lib/api';

function formatFare(fare?: number) {
  if (typeof fare !== 'number' || !Number.isFinite(fare)) return null;
  return `₹${fare}`;
}

function formatFrequency(freq?: number) {
  if (typeof freq !== 'number' || !Number.isFinite(freq)) return null;
  return `Every ${freq} min`;
}

export default function TabTwoScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const insets = {
    ...safeAreaInsets,
    bottom: safeAreaInsets.bottom + BottomTabInset + Spacing.three,
  };
  const theme = useTheme();

  const [routes, setRoutes] = React.useState<ApiRoute[]>([]);

  React.useEffect(() => {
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

  const contentPlatformStyle = Platform.select({
    android: {
      paddingTop: insets.top,
      paddingLeft: insets.left,
      paddingRight: insets.right,
      paddingBottom: insets.bottom,
    },
    web: {
      paddingTop: Spacing.six,
      paddingBottom: Spacing.four,
    },
  });

  return (
    <ScrollView
      style={[styles.scrollView, { backgroundColor: theme.background }]}
      contentInset={insets}
      contentContainerStyle={[styles.contentContainer, contentPlatformStyle]}>
      <ThemedView style={styles.container}>
        <ThemedView style={styles.titleContainer}>
          <ThemedText type="subtitle" themeColor="brand">
            Routes
          </ThemedText>
          <ThemedText style={styles.centerText} themeColor="textSecondary">
            Live routes, stops, and fare details.
          </ThemedText>
        </ThemedView>

        <ThemedView style={styles.sectionsWrapper}>
          <View style={styles.routesList}>
            {routes.map((route) => {
              const fareText = formatFare(route.fare);
              const freqText = formatFrequency(route.frequency);
              const stops = (route.stops ?? []).slice().sort((a, b) => a.order - b.order);

              return (
              <Pressable
                key={route._id}
                accessibilityRole="button"
                style={({ pressed }) => [styles.routePressable, pressed && styles.pressed]}>
                <ThemedView
                  type="backgroundElement"
                  style={[styles.routeCard, { borderColor: theme.border }]}>
                  <View style={styles.routeTopRow}>
                    <ThemedView type="backgroundSelected" style={styles.routeBadge}>
                      <ThemedText type="smallBold" themeColor="brand">
                        Route
                      </ThemedText>
                    </ThemedView>

                    <SymbolView
                      tintColor={theme.brand}
                      name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                      size={16}
                    />
                  </View>

                  <ThemedText type="default" style={styles.routeName}>
                    {route.routeName}
                  </ThemedText>

                  <View style={styles.routeMetaRow}>
                    <View style={styles.metaLeft}>
                      {!!fareText && (
                        <ThemedText type="small" themeColor="textSecondary">
                          Fare: {fareText}
                        </ThemedText>
                      )}
                      {!!freqText && (
                        <ThemedText type="small" themeColor="textSecondary">
                          {freqText}
                        </ThemedText>
                      )}
                    </View>
                    <ThemedView type="accent" style={styles.stopsPill}>
                      <ThemedText type="smallBold" themeColor="onAccent">
                        {stops.length} stops
                      </ThemedText>
                    </ThemedView>
                  </View>

                  {stops.length > 0 && (
                    <Collapsible title="Stops">
                      <View style={styles.stopsList}>
                        {stops.map((s) => (
                          <View key={`${route._id}-${s.order}`} style={styles.stopRow}>
                            <ThemedView type="backgroundSelected" style={styles.stopIndex}>
                              <ThemedText type="smallBold" themeColor="brand">
                                {s.order}
                              </ThemedText>
                            </ThemedView>
                            <ThemedText type="small">{s.name}</ThemedText>
                          </View>
                        ))}
                      </View>
                    </Collapsible>
                  )}
                </ThemedView>
              </Pressable>
              );
            })}
          </View>
        </ThemedView>
      </ThemedView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  container: {
    maxWidth: MaxContentWidth,
    flexGrow: 1,
  },
  titleContainer: {
    gap: Spacing.three,
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.six,
  },
  centerText: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  sectionsWrapper: {
    gap: Spacing.five,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.four,
  },
  routesList: {
    gap: Spacing.three,
  },
  routePressable: {
    alignSelf: 'stretch',
  },
  routeCard: {
    borderRadius: Spacing.four,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  routeTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routeBadge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
  routeName: {
    fontWeight: 700,
  },
  routeMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLeft: {
    gap: Spacing.half,
  },
  stopsPill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
  stopsList: {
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
});
