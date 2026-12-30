import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  Home,
  Music,
  Pause,
  Play,
  Search,
  Settings,
  SkipForward,
  Users,
} from 'lucide-react-native';
import { useActiveSession } from '../contexts/ActiveSessionContext';
import { SpringPressable } from './Motion';

export type BottomNavTab = 'home' | 'rooms' | 'search' | 'settings';

interface BottomDockProps {
  currentRoute: string;
  activeTab: BottomNavTab;
  onSelectHome: () => void;
  onSelectRooms: () => void;
  onPressCenter: () => void;
  onSelectSearch: () => void;
  onSelectSettings: () => void;
  onOpenActiveRoom: () => void;
}

export function BottomDock({
  currentRoute,
  activeTab,
  onSelectHome,
  onSelectRooms,
  onPressCenter,
  onSelectSearch,
  onSelectSettings,
  onOpenActiveRoom,
}: BottomDockProps) {
  const insets = useSafeAreaInsets();
  const { room, authState, currentTime, duration, isOwner, togglePlay, skipNext } =
    useActiveSession();

  const showMiniPlayer = Boolean(room) && currentRoute !== 'Room';
  const isPlaying = authState?.status === 'PLAYING';
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const thumbUri = authState?.videoId
    ? `https://i.ytimg.com/vi/${authState.videoId}/hqdefault.jpg`
    : null;

  const miniTranslate = useRef(new Animated.Value(showMiniPlayer ? 0 : 72)).current;
  const miniOpacity = useRef(new Animated.Value(showMiniPlayer ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(miniTranslate, {
        toValue: showMiniPlayer ? 0 : 28,
        damping: 20,
        stiffness: 200,
        useNativeDriver: true,
      }),
      Animated.timing(miniOpacity, {
        toValue: showMiniPlayer ? 1 : 0,
        duration: 200,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();
  }, [showMiniPlayer, miniOpacity, miniTranslate]);

  return (
    <View style={[styles.dockWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {/* Mini Player reflecting active room session */}
      {showMiniPlayer && room ? (
        <Animated.View
          style={[
            styles.miniWrap,
            { opacity: miniOpacity, transform: [{ translateY: miniTranslate }] },
          ]}
        >
          <Pressable style={styles.miniRow} onPress={onOpenActiveRoom}>
            {thumbUri ? (
              <Image source={{ uri: thumbUri }} style={styles.miniThumb} />
            ) : (
              <View style={styles.miniThumbFallback}>
                <Music color="#60A5FA" size={20} />
              </View>
            )}

            <View style={styles.miniMeta}>
              <Text style={styles.miniTitle} numberOfLines={1}>
                {authState?.title ?? room.name}
              </Text>
              <Text style={styles.miniSub} numberOfLines={1}>
                {authState?.channelTitle ?? `In room · ${room.code}`}
              </Text>
            </View>

            <View style={styles.miniControls}>
              <SpringPressable
                style={styles.miniPlayCircle}
                scaleTo={0.9}
                hitSlop={6}
                onPress={(e) => {
                  e.stopPropagation();
                  if (isOwner && authState?.videoId) {
                    void togglePlay();
                  } else {
                    onOpenActiveRoom();
                  }
                }}
              >
                {isPlaying ? (
                  <Pause color="#FFFFFF" size={18} fill="#FFFFFF" />
                ) : (
                  <Play color="#FFFFFF" size={18} fill="#FFFFFF" style={{ marginLeft: 2 }} />
                )}
              </SpringPressable>

              <SpringPressable
                style={styles.miniSkipBtn}
                scaleTo={0.9}
                hitSlop={8}
                onPress={(e) => {
                  e.stopPropagation();
                  if (isOwner) {
                    void skipNext();
                  } else {
                    onOpenActiveRoom();
                  }
                }}
              >
                <SkipForward
                  color={isOwner ? '#FFFFFF' : '#6D7A90'}
                  size={20}
                  fill={isOwner ? '#FFFFFF' : 'transparent'}
                />
              </SpringPressable>
            </View>
          </Pressable>

          {/* Full-width glowing electric-blue progress bar */}
          <View style={styles.miniProgressTrack}>
            <View style={[styles.miniProgressFill, { width: `${progressPct}%` }]} />
          </View>
        </Animated.View>
      ) : null}

      {/* Bottom Navigation Bar */}
      <View style={styles.navBar}>
        {/* Home */}
        <SpringPressable
          containerStyle={styles.navCol}
          style={styles.navItem}
          scaleTo={0.92}
          onPress={onSelectHome}
        >
          <Home
            color={activeTab === 'home' ? '#4A90FF' : '#8E9CB2'}
            size={22}
            fill={activeTab === 'home' ? '#4A90FF' : 'transparent'}
            strokeWidth={activeTab === 'home' ? 2.1 : 1.9}
          />
          <Text style={[styles.navLabel, activeTab === 'home' && styles.navLabelActive]}>
            Home
          </Text>
        </SpringPressable>

        {/* Rooms */}
        <SpringPressable
          containerStyle={styles.navCol}
          style={styles.navItem}
          scaleTo={0.92}
          onPress={onSelectRooms}
        >
          <Users
            color={activeTab === 'rooms' ? '#4A90FF' : '#8E9CB2'}
            size={22}
            strokeWidth={activeTab === 'rooms' ? 2.2 : 1.9}
          />
          <Text style={[styles.navLabel, activeTab === 'rooms' && styles.navLabelActive]}>
            Rooms
          </Text>
        </SpringPressable>

        {/* Center glowing music button */}
        <View style={styles.centerSlot}>
          <SpringPressable
            style={styles.centerBtnShadow}
            scaleTo={0.91}
            onPress={onPressCenter}
            accessibilityLabel={room ? 'Open active listening room' : 'Create a room'}
          >
            <View style={styles.centerBtn}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg width="100%" height="100%" viewBox="0 0 60 60">
                  <Defs>
                    <LinearGradient id="centerOrbGrad" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0%" stopColor="#38BDF8" />
                      <Stop offset="48%" stopColor="#3B82F6" />
                      <Stop offset="100%" stopColor="#6366F1" />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={60} height={60} fill="url(#centerOrbGrad)" />
                </Svg>
              </View>
              <Music color="#FFFFFF" size={26} strokeWidth={2.4} />
            </View>
          </SpringPressable>
        </View>

        {/* Search */}
        <SpringPressable
          containerStyle={styles.navCol}
          style={styles.navItem}
          scaleTo={0.92}
          onPress={onSelectSearch}
        >
          <Search
            color={activeTab === 'search' ? '#4A90FF' : '#8E9CB2'}
            size={22}
            strokeWidth={activeTab === 'search' ? 2.3 : 1.9}
          />
          <Text style={[styles.navLabel, activeTab === 'search' && styles.navLabelActive]}>
            Search
          </Text>
        </SpringPressable>

        {/* Settings */}
        <SpringPressable
          containerStyle={styles.navCol}
          style={styles.navItem}
          scaleTo={0.92}
          onPress={onSelectSettings}
        >
          <Settings
            color={activeTab === 'settings' ? '#4A90FF' : '#8E9CB2'}
            size={22}
            strokeWidth={activeTab === 'settings' ? 2.2 : 1.9}
          />
          <Text style={[styles.navLabel, activeTab === 'settings' && styles.navLabelActive]}>
            Settings
          </Text>
        </SpringPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0A1019',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    zIndex: 50,
  },

  /* Mini Player */
  miniWrap: {
    backgroundColor: '#0F1724',
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
  },
  miniThumb: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#182235',
  },
  miniThumbFallback: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMeta: {
    flex: 1,
    minWidth: 0,
  },
  miniTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  miniSub: {
    color: '#94A3B8',
    fontSize: 12.5,
    marginTop: 2,
    includeFontPadding: false,
  },
  miniControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniPlayCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSkipBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniProgressTrack: {
    height: 3,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  miniProgressFill: {
    height: '100%',
    backgroundColor: '#4A90FF',
    shadowColor: '#38BDF8',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 5,
  },

  /* Bottom Nav Bar */
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 68,
    paddingHorizontal: 6,
  },
  navCol: {
    flex: 1,
    minWidth: 0,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8E9CB2',
    includeFontPadding: false,
  },
  navLabelActive: {
    color: '#4A90FF',
    fontWeight: '700',
  },
  centerSlot: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBtnShadow: {
    borderRadius: 29,
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 10,
  },
  centerBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
