import React, { PropsWithChildren, useEffect, useMemo } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Spacing } from '@/constants/theme';

type BottomDrawerProps = PropsWithChildren<{
  collapsedHeight?: number;
  expandedHeight?: number;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}>;

export function BottomDrawer({
  children,
  collapsedHeight = 120,
  expandedHeight,
  expanded,
  onExpandedChange,
}: BottomDrawerProps) {
  const screenHeight = Dimensions.get('window').height;
  const maxHeight = expandedHeight ?? Math.round(screenHeight * 0.68);

  const minTranslateY = 0;
  const maxTranslateY = Math.max(0, maxHeight - collapsedHeight);

  const translateY = useSharedValue(maxTranslateY);
  const startY = useSharedValue(0);
  const isExpanded = useSharedValue(false);

  const setExpanded = (expanded: boolean) => {
    onExpandedChange?.(expanded);
  };

  const snapTo = (expanded: boolean) => {
    'worklet';
    const dest = expanded ? minTranslateY : maxTranslateY;
    translateY.value = withTiming(dest, { duration: 220, easing: Easing.out(Easing.cubic) });
    if (isExpanded.value !== expanded) {
      isExpanded.value = expanded;
      if (onExpandedChange) runOnJS(setExpanded)(expanded);
    }
  };

  useEffect(() => {
    if (typeof expanded !== 'boolean') return;
    translateY.value = withTiming(expanded ? minTranslateY : maxTranslateY, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
    isExpanded.value = expanded;
    // Intentionally do not call onExpandedChange here to avoid feedback loops
    // in controlled mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, maxTranslateY, minTranslateY]);

  const pan = useMemo(() => {
    return Gesture.Pan()
      .onBegin(() => {
        startY.value = translateY.value;
      })
      .onUpdate((evt) => {
        const next = startY.value + evt.translationY;
        translateY.value = Math.min(maxTranslateY, Math.max(minTranslateY, next));
      })
      .onEnd((evt) => {
        const projected = translateY.value + evt.velocityY * 0.05;
        const shouldExpand = projected < maxTranslateY * 0.5;
        snapTo(shouldExpand);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxTranslateY, minTranslateY]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.value }],
    };
  });

  return (
    <View style={[styles.wrapper, { height: maxHeight }]} pointerEvents="box-none">
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, animatedStyle]}>
          <View style={styles.handle} />
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'box-none',
  },
  sheet: {
    flex: 1,
    marginHorizontal: Spacing.four,
    borderTopLeftRadius: Spacing.four,
    borderTopRightRadius: Spacing.four,
    overflow: 'hidden',
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 999,
    alignSelf: 'center',
    marginTop: Spacing.two,
    marginBottom: Spacing.two,
    backgroundColor: '#000000',
    opacity: 0.5,
  },
});
