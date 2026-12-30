import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors } from '../theme';

/**
 * Living atmospheric background with slowly drifting luminous orbs.
 * Pure Animated API (native driver) — silky 60fps in Expo Go.
 */
export function AmbientBackdrop({ accent = 'violet' }: { accent?: 'violet' | 'cyan' }) {
  const driftA = useRef(new Animated.Value(0)).current;
  const driftB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(driftA, {
          toValue: 1,
          duration: 7500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftA, {
          toValue: 0,
          duration: 7500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(driftB, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftB, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
    };
  }, [driftA, driftB]);

  const orbATranslateY = driftA.interpolate({ inputRange: [0, 1], outputRange: [0, 26] });
  const orbATranslateX = driftA.interpolate({ inputRange: [0, 1], outputRange: [0, 18] });
  const orbBTranslateY = driftB.interpolate({ inputRange: [0, 1], outputRange: [0, -28] });
  const orbBTranslateX = driftB.interpolate({ inputRange: [0, 1], outputRange: [0, -20] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.orbA,
          {
            backgroundColor:
              accent === 'cyan' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(124, 92, 255, 0.24)',
            transform: [{ translateX: orbATranslateX }, { translateY: orbATranslateY }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orbB,
          {
            backgroundColor:
              accent === 'cyan' ? 'rgba(124, 92, 255, 0.18)' : 'rgba(56, 189, 248, 0.16)',
            transform: [{ translateX: orbBTranslateX }, { translateY: orbBTranslateY }],
          },
        ]}
      />
      <View style={styles.orbC} />
    </View>
  );
}

/**
 * Staggered entrance animation (fade + subtle upward spring).
 */
export function FadeSlideIn({
  children,
  delay = 0,
  offset = 18,
  style,
}: {
  children: ReactNode;
  delay?: number;
  offset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offset)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 420,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        damping: 18,
        stiffness: 150,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Tactile spring-scale button wrapper for crisp mobile feedback.
 */
export function SpringPressable({
  children,
  style,
  containerStyle,
  scaleTo = 0.96,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const flat = StyleSheet.flatten(style);
  const { flex, ...innerStyle } = (flat ?? {}) as ViewStyle;
  const outerFlex = flex !== undefined ? { flex } : undefined;

  return (
    <Pressable
      {...rest}
      style={[outerFlex, containerStyle]}
      onPressIn={(e) => {
        Animated.spring(scale, {
          toValue: scaleTo,
          damping: 16,
          stiffness: 260,
          useNativeDriver: true,
        }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        Animated.spring(scale, {
          toValue: 1,
          damping: 12,
          stiffness: 220,
          useNativeDriver: true,
        }).start();
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[innerStyle, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Translucent glassmorphic surface with crisp top-edge sheen.
 */
export function GlassCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.glass, style]}>
      <View pointerEvents="none" style={styles.glassSheen} />
      {children}
    </View>
  );
}

/**
 * Expanding radar pulse dot indicating live room connectivity.
 */
export function LivePulseDot({ color = colors.success, active = true }: { color?: string; active?: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.5] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0] });

  return (
    <View style={styles.pulseWrap}>
      {active && (
        <Animated.View
          style={[
            styles.pulseRing,
            { backgroundColor: color, opacity: ringOpacity, transform: [{ scale: ringScale }] },
          ]}
        />
      )}
      <View style={[styles.pulseCore, { backgroundColor: color }]} />
    </View>
  );
}

/**
 * Dancing studio equalizer bars — active while track is PLAYING, calm when paused.
 */
export function AnimatedEqualizer({
  playing,
  color = colors.primarySoft,
  barCount = 4,
  height = 18,
}: {
  playing: boolean;
  color?: string;
  barCount?: number;
  height?: number;
}) {
  const bars = useRef(
    Array.from({ length: barCount }, () => new Animated.Value(0.25)),
  ).current;

  useEffect(() => {
    if (!playing) {
      bars.forEach((b) =>
        Animated.timing(b, {
          toValue: 0.22,
          duration: 240,
          useNativeDriver: true,
        }).start(),
      );
      return;
    }

    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, {
            toValue: 0.95,
            duration: 280 + i * 95,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(b, {
            toValue: 0.25 + (i % 2) * 0.15,
            duration: 260 + i * 80,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [playing, bars]);

  return (
    <View style={[styles.eqRow, { height }]}>
      {bars.map((val, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.eqBar,
            {
              height,
              backgroundColor: idx % 2 === 0 ? color : colors.cyan,
              transform: [{ scaleY: val }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  orbA: {
    position: 'absolute',
    top: -110,
    left: -90,
    width: 300,
    height: 300,
    borderRadius: 150,
  },
  orbB: {
    position: 'absolute',
    top: 220,
    right: -120,
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  orbC: {
    position: 'absolute',
    bottom: -140,
    left: 20,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(251, 146, 60, 0.09)',
  },
  glass: {
    backgroundColor: colors.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  glassSheen: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1,
    backgroundColor: colors.highlight,
  },
  pulseWrap: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pulseCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  eqBar: {
    width: 3.5,
    borderRadius: 2,
  },
});
