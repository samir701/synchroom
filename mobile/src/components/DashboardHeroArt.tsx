import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/**
 * SyncRoom soundwave logo mark + wordmark matching the mobile hero design.
 */
export function SyncRoomWaveLogo() {
  return (
    <View style={styles.logoRow}>
      <Svg width={36} height={32} viewBox="0 0 36 32">
        <Defs>
          <LinearGradient id="waveGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#38BDF8" />
            <Stop offset="55%" stopColor="#3B82F6" />
            <Stop offset="100%" stopColor="#6366F1" />
          </LinearGradient>
        </Defs>
        <Rect x={2} y={13} width={2.8} height={6} rx={1.4} fill="url(#waveGrad)" opacity={0.85} />
        <Rect x={7} y={9} width={3.2} height={14} rx={1.6} fill="url(#waveGrad)" />
        <Rect x={12.4} y={3} width={3.6} height={26} rx={1.8} fill="url(#waveGrad)" />
        <Rect x={18.2} y={10} width={3.2} height={12} rx={1.6} fill="url(#waveGrad)" />
        <Rect x={23.6} y={7.5} width={3.2} height={17} rx={1.6} fill="url(#waveGrad)" />
        <Rect x={28.8} y={12} width={2.8} height={8} rx={1.4} fill="url(#waveGrad)" opacity={0.9} />
        <Rect x={33} y={14.2} width={2.4} height={3.6} rx={1.2} fill="url(#waveGrad)" opacity={0.75} />
      </Svg>
      <Text style={styles.wordmark}>
        Sync<Text style={styles.wordmarkAccent}>Room</Text>
      </Text>
    </View>
  );
}

/**
 * Animated waving hand emoji for the hero greeting.
 */
export function WavingHand() {
  const wave = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, {
          toValue: 1,
          duration: 300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave, {
          toValue: -0.6,
          duration: 300,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave, {
          toValue: 0.75,
          duration: 280,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave, {
          toValue: 0,
          duration: 320,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.delay(2500),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [wave]);

  const rotate = wave.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-14deg', '0deg', '18deg'],
  });

  return (
    <Animated.Text style={[styles.hand, { transform: [{ rotate }] }]}>
      👋
    </Animated.Text>
  );
}

/**
 * Complete, cleanly proportioned 3D-style glowing over-ear headphones + floating notes.
 * Pure transparent SVG with generous padding so nothing is ever clipped or disconnected.
 */
export function HeroHeadphones() {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const noteA = useRef(new Animated.Value(0)).current;
  const noteB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const hpLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const makeNoteLoop = (val: Animated.Value, duration: number, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );

    const loopA = makeNoteLoop(noteA, 2300, 0);
    const loopB = makeNoteLoop(noteB, 2700, 600);
    hpLoop.start();
    loopA.start();
    loopB.start();

    return () => {
      hpLoop.stop();
      loopA.stop();
      loopB.stop();
    };
  }, [floatAnim, noteA, noteB]);

  const hpY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const noteAY = noteA.interpolate({ inputRange: [0, 1], outputRange: [4, -10] });
  const noteAOpacity = noteA.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 0.95, 0.5] });
  const noteBY = noteB.interpolate({ inputRange: [0, 1], outputRange: [5, -8] });
  const noteBOpacity = noteB.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 0.85, 0.4] });

  return (
    <View pointerEvents="none" style={styles.artContainer}>
      {/* Floating music notes */}
      <Animated.View
        style={[
          styles.noteA,
          { opacity: noteAOpacity, transform: [{ translateY: noteAY }, { rotate: '-10deg' }] },
        ]}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path
            d="M9 18V5l12-2v13"
            stroke="#5EA5FF"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Circle cx={6.5} cy={18} r={2.8} fill="#5EA5FF" />
          <Circle cx={18.5} cy={16} r={2.8} fill="#3B82F6" />
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.noteB,
          { opacity: noteBOpacity, transform: [{ translateY: noteBY }, { rotate: '10deg' }] },
        ]}
      >
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path
            d="M12 18V5l8-1.5"
            stroke="#60A5FA"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Circle cx={9} cy={18} r={3.2} fill="#60A5FA" />
        </Svg>
      </Animated.View>

      {/* Complete, anchored over-ear headphones tilted slightly for 3D flair */}
      <Animated.View style={{ transform: [{ translateY: hpY }] }}>
        <Svg width={156} height={156} viewBox="0 0 220 220">
          <Defs>
            {/* Radial glow behind headphones */}
            <RadialGradient id="hpAura" cx="56%" cy="54%" r="48%">
              <Stop offset="0%" stopColor="#2563EB" stopOpacity={0.36} />
              <Stop offset="55%" stopColor="#1D4ED8" stopOpacity={0.12} />
              <Stop offset="100%" stopColor="#1D4ED8" stopOpacity={0} />
            </RadialGradient>
            {/* Headband metallic gradient */}
            <LinearGradient id="hpBand" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#4F627D" />
              <Stop offset="45%" stopColor="#1E293B" />
              <Stop offset="100%" stopColor="#0F172A" />
            </LinearGradient>
            {/* Headband inner padding */}
            <LinearGradient id="hpBandPad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#253145" />
              <Stop offset="100%" stopColor="#0C121D" />
            </LinearGradient>
            {/* Earcup shell */}
            <LinearGradient id="hpShell" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#334155" />
              <Stop offset="50%" stopColor="#151D2B" />
              <Stop offset="100%" stopColor="#090D16" />
            </LinearGradient>
            {/* Plush ear cushion */}
            <LinearGradient id="hpCushion" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#1F293A" />
              <Stop offset="100%" stopColor="#070B12" />
            </LinearGradient>
            {/* Neon ring gradient */}
            <LinearGradient id="hpNeon" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#38BDF8" />
              <Stop offset="50%" stopColor="#3B82F6" />
              <Stop offset="100%" stopColor="#818CF8" />
            </LinearGradient>
          </Defs>

          {/* Soft ambient halo */}
          <Circle cx={116} cy={118} r={92} fill="url(#hpAura)" />
          <Path
            d="M 42 74 A 86 86 0 0 1 182 52"
            stroke="#3B82F6"
            strokeWidth={1.2}
            strokeOpacity={0.2}
            fill="none"
          />

          {/* Rotate the entire cohesive headphones assembly smoothly */}
          <G transform="rotate(-8 110 118)">
            {/* === 1. SYMMETRICAL HEADBAND ARCH (anchored x=50..170) === */}
            {/* Soft inner foam cushion under top arch */}
            <Path
              d="M 55 112 C 55 50, 165 50, 165 112"
              stroke="url(#hpBandPad)"
              strokeWidth={16}
              strokeLinecap="round"
              fill="none"
            />
            {/* Main outer metallic headband */}
            <Path
              d="M 50 116 C 50 38, 170 38, 170 116"
              stroke="url(#hpBand)"
              strokeWidth={18}
              strokeLinecap="round"
              fill="none"
            />
            {/* Rim specular highlight along top curve */}
            <Path
              d="M 68 62 C 88 42, 132 42, 152 62"
              stroke="#93C5FD"
              strokeWidth={2}
              strokeOpacity={0.5}
              strokeLinecap="round"
              fill="none"
            />

            {/* === 2. LEFT & RIGHT SLIDER YOKES (connect headband cleanly to earcups) === */}
            <Rect
              x={42}
              y={104}
              width={16}
              height={28}
              rx={5}
              fill="#1E293B"
              stroke="#475569"
              strokeWidth={1.2}
            />
            <Rect
              x={162}
              y={104}
              width={16}
              height={28}
              rx={5}
              fill="#1E293B"
              stroke="#475569"
              strokeWidth={1.2}
            />
            {/* Subtle blue accent ticks on sliders */}
            <Rect x={48} y={110} width={4} height={14} rx={2} fill="#38BDF8" opacity={0.55} />
            <Rect x={168} y={110} width={4} height={14} rx={2} fill="#38BDF8" opacity={0.55} />

            {/* === 3. LEFT EARCUP (slightly recessed for depth) === */}
            {/* Outer shell */}
            <Ellipse
              cx={54}
              cy={148}
              rx={22}
              ry={34}
              fill="url(#hpShell)"
              stroke="#334155"
              strokeWidth={1.2}
            />
            {/* Plush inner cushion facing inward */}
            <Ellipse
              cx={67}
              cy={148}
              rx={15}
              ry={30}
              fill="url(#hpCushion)"
              stroke="#243044"
              strokeWidth={1}
            />
            {/* Dark speaker cavity */}
            <Ellipse cx={70} cy={148} rx={9} ry={21} fill="#05080F" />
            {/* Glowing ring edge visible on left cup */}
            <Ellipse
              cx={46}
              cy={148}
              rx={7}
              ry={21}
              stroke="#3B82F6"
              strokeWidth={4}
              strokeOpacity={0.28}
              fill="none"
            />
            <Ellipse
              cx={46}
              cy={148}
              rx={7}
              ry={21}
              stroke="url(#hpNeon)"
              strokeWidth={2}
              fill="none"
            />

            {/* === 4. RIGHT EARCUP (hero cup with full glowing LED ring) === */}
            {/* Plush inner cushion facing inward */}
            <Ellipse
              cx={151}
              cy={148}
              rx={18}
              ry={32}
              fill="url(#hpCushion)"
              stroke="#243044"
              strokeWidth={1.2}
            />
            {/* Outer glossy shell body */}
            <Ellipse
              cx={164}
              cy={148}
              rx={27}
              ry={36}
              fill="url(#hpShell)"
              stroke="#475569"
              strokeWidth={1.2}
            />
            {/* Inner face plate */}
            <Ellipse
              cx={168}
              cy={148}
              rx={22}
              ry={30}
              fill="#0B111C"
              stroke="#243044"
              strokeWidth={1}
            />
            {/* Multi-layer neon LED ring */}
            <Ellipse
              cx={168}
              cy={148}
              rx={16}
              ry={23}
              stroke="#3B82F6"
              strokeWidth={8}
              strokeOpacity={0.24}
              fill="none"
            />
            <Ellipse
              cx={168}
              cy={148}
              rx={16}
              ry={23}
              stroke="#38BDF8"
              strokeWidth={4.5}
              strokeOpacity={0.5}
              fill="none"
            />
            <Ellipse
              cx={168}
              cy={148}
              rx={16}
              ry={23}
              stroke="url(#hpNeon)"
              strokeWidth={2.4}
              fill="none"
            />
            {/* Bright specular spark arc on ring */}
            <Path
              d="M 159 128 A 16 23 0 0 1 182 140"
              stroke="#E0F2FE"
              strokeWidth={1.4}
              strokeOpacity={0.85}
              strokeLinecap="round"
              fill="none"
            />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  wordmark: {
    fontSize: 23,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    includeFontPadding: false,
  },
  wordmarkAccent: {
    color: '#4A90FF',
  },
  hand: {
    fontSize: 26,
    includeFontPadding: false,
  },
  artContainer: {
    width: 156,
    height: 156,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteA: {
    position: 'absolute',
    left: 2,
    top: 24,
    zIndex: 2,
  },
  noteB: {
    position: 'absolute',
    left: 10,
    top: 66,
    zIndex: 2,
  },
});
