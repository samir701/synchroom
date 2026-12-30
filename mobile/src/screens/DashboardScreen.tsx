import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  ArrowUpRight,
  Crown,
  Globe,
  Headphones,
  Lock,
  LogIn,
  Plus,
  Users,
  X,
} from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  HeroHeadphones,
  SyncRoomWaveLogo,
  WavingHand,
} from '../components/DashboardHeroArt';
import {
  AmbientBackdrop,
  FadeSlideIn,
  GlassCard,
  LivePulseDot,
  SpringPressable,
} from '../components/Motion';
import { useActiveSession } from '../contexts/ActiveSessionContext';
import { useAuth } from '../contexts/AuthContext';
import { createRoom, joinRoomByCode, listMyRooms } from '../services/api';
import { colors } from '../theme';
import type { RoomPrivacy, RoomSummary } from '../types';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;

export function DashboardScreen({ navigation, route }: Props) {
  const { appUser, user } = useAuth();
  const { room: activeRoom } = useActiveSession();
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const roomsSectionY = useRef(0);
  const [ownedRooms, setOwnedRooms] = useState<RoomSummary[]>([]);
  const [joinedRooms, setJoinedRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [joinVisible, setJoinVisible] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [createVisible, setCreateVisible] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [privacy, setPrivacy] = useState<RoomPrivacy>('PRIVATE');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const createSheetY = useRef(new Animated.Value(380)).current;
  const createBackdrop = useRef(new Animated.Value(0)).current;
  const joinSheetY = useRef(new Animated.Value(320)).current;
  const joinBackdrop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (createVisible) {
      Animated.parallel([
        Animated.timing(createBackdrop, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.spring(createSheetY, {
          toValue: 0,
          damping: 20,
          stiffness: 180,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      createSheetY.setValue(380);
      createBackdrop.setValue(0);
    }
  }, [createVisible, createBackdrop, createSheetY]);

  useEffect(() => {
    if (joinVisible) {
      Animated.parallel([
        Animated.timing(joinBackdrop, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.spring(joinSheetY, {
          toValue: 0,
          damping: 20,
          stiffness: 180,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      joinSheetY.setValue(320);
      joinBackdrop.setValue(0);
    }
  }, [joinVisible, joinBackdrop, joinSheetY]);

  const closeCreateSheet = useCallback(() => {
    Animated.parallel([
      Animated.timing(createBackdrop, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(createSheetY, {
        toValue: 380,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      setCreateVisible(false);
      setCreateError(null);
    });
  }, [createBackdrop, createSheetY]);

  const closeJoinSheet = useCallback(() => {
    Animated.parallel([
      Animated.timing(joinBackdrop, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(joinSheetY, {
        toValue: 320,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      setJoinVisible(false);
      setJoinError(null);
    });
  }, [joinBackdrop, joinSheetY]);

  const loadRooms = useCallback(async () => {
    try {
      setError(null);
      const data = await listMyRooms();
      setOwnedRooms(data.ownedRooms);
      setJoinedRooms(data.joinedRooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rooms.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      void loadRooms();
    });
    return unsub;
  }, [navigation, loadRooms]);

  // Respond to bottom nav actions (Home scroll top / Rooms scroll down / Center openCreate)
  useEffect(() => {
    if (route.params?.section === 'home') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } else if (route.params?.section === 'rooms') {
      scrollRef.current?.scrollTo({ y: Math.max(0, roomsSectionY.current - 12), animated: true });
    }
  }, [route.params?.section]);

  useEffect(() => {
    if (route.params?.openCreate) {
      setCreateVisible(true);
    }
  }, [route.params?.openCreate]);

  async function handleJoin() {
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setJoinError('Enter a valid room code (at least 4 characters).');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const result = await joinRoomByCode(cleaned);
      setJoinCode('');
      setJoinVisible(false);
      navigation.navigate('Room', { roomCode: result.room.code });
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setJoining(false);
    }
  }

  async function handleCreate() {
    if (roomName.trim().length < 2) {
      setCreateError('Room name must be at least 2 characters.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const room = await createRoom({
        name: roomName.trim(),
        description: roomDesc.trim() || null,
        privacy,
        maxMembers: 50,
      });
      setCreateVisible(false);
      setRoomName('');
      setRoomDesc('');
      navigation.navigate('Room', { roomCode: room.code });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setCreating(false);
    }
  }

  const displayName =
    appUser?.profile?.displayName ?? user?.email?.split('@')[0] ?? 'Listener';
  const firstName = displayName.split(' ')[0];
  const avatarInitials = displayName.slice(0, 2).toUpperCase();
  const avatarUrl = appUser?.profile?.avatarUrl ?? null;

  function renderRoomCard(room: RoomSummary, idx: number, owned: boolean) {
    const accentColor = owned ? colors.primarySoft : colors.cyan;
    return (
      <FadeSlideIn key={room.code} delay={80 + idx * 55} offset={16}>
        <SpringPressable
          style={[
            styles.roomCard,
            {
              borderColor: owned
                ? 'rgba(124, 92, 255, 0.28)'
                : 'rgba(56, 189, 248, 0.22)',
            },
          ]}
          scaleTo={0.975}
          onPress={() => navigation.navigate('Room', { roomCode: room.code })}
        >
          <View style={styles.roomTopRow}>
            <View
              style={[
                styles.roomBadgeIcon,
                {
                  backgroundColor: owned
                    ? 'rgba(124, 92, 255, 0.16)'
                    : 'rgba(56, 189, 248, 0.14)',
                },
              ]}
            >
              {owned ? (
                <Crown color={colors.primarySoft} size={17} />
              ) : (
                <Headphones color={colors.cyan} size={17} />
              )}
            </View>
            <View style={styles.flex}>
              <Text style={styles.roomName} numberOfLines={1}>
                {room.name}
              </Text>
              <View style={styles.codeLine}>
                <LivePulseDot color={owned ? colors.success : colors.cyan} />
                <Text style={styles.roomCode}>{room.code}</Text>
              </View>
            </View>
            <View style={styles.enterArrow}>
              <ArrowUpRight color={accentColor} size={17} />
            </View>
          </View>

          {room.description ? (
            <Text style={styles.roomDesc} numberOfLines={2}>
              {room.description}
            </Text>
          ) : null}

          <View style={styles.roomFooter}>
            <View style={styles.footerLeft}>
              <View style={styles.metaChip}>
                <Users color={accentColor} size={12} />
                <Text style={styles.metaChipText}>
                  {room.memberCount}/{room.maxMembers}
                </Text>
              </View>
              <View style={styles.metaChip}>
                {room.privacy === 'PRIVATE' ? (
                  <Lock color={colors.accent} size={11} />
                ) : (
                  <Globe color={colors.success} size={11} />
                )}
                <Text
                  style={[
                    styles.metaChipText,
                    { color: room.privacy === 'PRIVATE' ? colors.accent : colors.success },
                  ]}
                >
                  {room.privacy === 'PRIVATE' ? 'Private' : 'Public'}
                </Text>
              </View>
            </View>
            <Text style={styles.ownerHandle}>@{room.owner.username}</Text>
          </View>
        </SpringPressable>
      </FadeSlideIn>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <AmbientBackdrop accent="cyan" />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: activeRoom ? 182 : 108 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadRooms();
            }}
            tintColor={colors.primarySoft}
            colors={[colors.primary, colors.cyan]}
          />
        }
      >
        {/* Upper Brand Bar: Wave Logo + Avatar with online dot */}
        <FadeSlideIn delay={15} style={styles.topBar}>
          <SyncRoomWaveLogo />
          <SpringPressable
            style={styles.avatarWrap}
            onPress={() => navigation.navigate('Profile')}
            accessibilityLabel="Open Profile"
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{avatarInitials}</Text>
              </View>
            )}
            <View style={styles.onlineDot} />
          </SpringPressable>
        </FadeSlideIn>

        {/* Hero Section: Greeting + Seamless Glowing Headphones */}
        <View style={styles.heroSection}>
          <FadeSlideIn delay={60} offset={16} style={styles.heroTextCol}>
            <View style={styles.greetingLine}>
              <Text style={styles.greetingText} numberOfLines={1}>
                Hey <Text style={styles.greetingName}>{firstName}!</Text>
              </Text>
              <WavingHand />
            </View>
            <Text style={styles.heroSubtitle}>Listen. Sync. Enjoy together.</Text>
            <Text style={styles.heroDesc}>
              Create or join a room and enjoy your favorite music with friends in real-time.
            </Text>
          </FadeSlideIn>

          <FadeSlideIn delay={120} offset={10} style={styles.heroArtWrap}>
            <HeroHeadphones />
          </FadeSlideIn>
        </View>

        {/* Two Side-by-Side Pill Action Buttons */}
        <FadeSlideIn delay={150} offset={14} style={styles.actionRow}>
          <SpringPressable
            containerStyle={styles.pillCol}
            style={styles.createPillShadow}
            scaleTo={0.96}
            onPress={() => setCreateVisible(true)}
          >
            <View style={styles.createPillInner}>
              <View pointerEvents="none" style={styles.gradientBg}>
                <Svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="createBtnGrad" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0%" stopColor="#4F9BFF" />
                      <Stop offset="55%" stopColor="#4F6EF7" />
                      <Stop offset="100%" stopColor="#6355F5" />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={100} height={40} fill="url(#createBtnGrad)" />
                </Svg>
              </View>
              <Plus color="#FFFFFF" size={18} strokeWidth={2.5} />
              <Text style={styles.pillText} numberOfLines={1}>
                Create Room
              </Text>
            </View>
          </SpringPressable>

          <SpringPressable
            containerStyle={styles.pillCol}
            scaleTo={0.96}
            onPress={() => {
              setJoinError(null);
              setJoinVisible(true);
            }}
          >
            <View style={styles.joinPillInner}>
              <LogIn color="#FFFFFF" size={17} strokeWidth={2.3} />
              <Text style={styles.pillText} numberOfLines={1}>
                Join Room
              </Text>
            </View>
          </SpringPressable>
        </FadeSlideIn>

        {error ? (
          <FadeSlideIn>
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          </FadeSlideIn>
        ) : null}

        {/* Owned rooms */}
        <View onLayout={(e) => { roomsSectionY.current = e.nativeEvent.layout.y; }}>
          <FadeSlideIn delay={190} style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Hosted by You</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{ownedRooms.length}</Text>
            </View>
          </FadeSlideIn>
        </View>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.primarySoft} size="small" />
            <Text style={styles.emptyText}>Syncing your studio rooms...</Text>
          </View>
        ) : ownedRooms.length === 0 ? (
          <FadeSlideIn delay={210}>
            <GlassCard style={styles.emptyCard}>
              <Crown color={colors.primarySoft} size={22} />
              <Text style={styles.emptyTitle}>No hosted rooms yet</Text>
              <Text style={styles.emptyText}>
                Tap Create Room above and invite friends with a single code.
              </Text>
            </GlassCard>
          </FadeSlideIn>
        ) : (
          ownedRooms.map((room, idx) => renderRoomCard(room, idx, true))
        )}

        {/* Joined rooms */}
        <FadeSlideIn delay={230} style={[styles.sectionHeader, { marginTop: 22 }]}>
          <Text style={styles.sectionTitle}>Joined Sessions</Text>
          <View style={[styles.countBadge, { backgroundColor: 'rgba(56, 189, 248, 0.14)' }]}>
            <Text style={[styles.countBadgeText, { color: colors.cyan }]}>
              {joinedRooms.length}
            </Text>
          </View>
        </FadeSlideIn>

        {joinedRooms.length === 0 && !loading ? (
          <FadeSlideIn delay={250}>
            <GlassCard style={styles.emptyCard}>
              <Headphones color={colors.cyan} size={22} />
              <Text style={styles.emptyTitle}>Quiet on the airwaves</Text>
              <Text style={styles.emptyText}>
                Tap Join Room and enter a friend’s code to tune in together.
              </Text>
            </GlassCard>
          </FadeSlideIn>
        ) : (
          joinedRooms.map((room, idx) => renderRoomCard(room, idx, false))
        )}
      </ScrollView>

      {/* Animated Join Room bottom sheet */}
      <Modal visible={joinVisible} animationType="none" transparent onRequestClose={closeJoinSheet}>
        <Animated.View style={[styles.modalBackdrop, { opacity: joinBackdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeJoinSheet} />
          <Animated.View style={[styles.sheetCard, { transform: [{ translateY: joinSheetY }] }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.sheetTitle}>Join a Room</Text>
                <Text style={styles.sheetSub}>Enter the invite code shared by your host.</Text>
              </View>
              <SpringPressable style={styles.closeBtn} onPress={closeJoinSheet}>
                <X color={colors.textSecondary} size={18} />
              </SpringPressable>
            </View>

            {joinError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{joinError}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Room Code</Text>
            <TextInput
              style={[styles.sheetInput, styles.codeInput]}
              placeholder="e.g. K7M2P9XQ"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              autoFocus
              value={joinCode}
              onChangeText={(t) => setJoinCode(t.toUpperCase())}
              onSubmitEditing={() => void handleJoin()}
              returnKeyType="go"
            />

            <SpringPressable
              style={[styles.sheetPrimaryBtn, joining && styles.disabled, { marginTop: 8 }]}
              onPress={() => void handleJoin()}
              disabled={joining}
            >
              {joining ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.sheetPrimaryText}>Join Listening Room</Text>
              )}
            </SpringPressable>
          </Animated.View>
        </Animated.View>
      </Modal>

      {/* Animated Create Room bottom sheet */}
      <Modal
        visible={createVisible}
        animationType="none"
        transparent
        onRequestClose={closeCreateSheet}
      >
        <Animated.View style={[styles.modalBackdrop, { opacity: createBackdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeCreateSheet} />
          <Animated.View style={[styles.sheetCard, { transform: [{ translateY: createSheetY }] }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.sheetTitle}>New Studio Room</Text>
                <Text style={styles.sheetSub}>Set up your synchronized listening space.</Text>
              </View>
              <SpringPressable style={styles.closeBtn} onPress={closeCreateSheet}>
                <X color={colors.textSecondary} size={18} />
              </SpringPressable>
            </View>

            {createError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{createError}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Room Name</Text>
            <TextInput
              style={styles.sheetInput}
              placeholder="Late Night Synth"
              placeholderTextColor={colors.textMuted}
              value={roomName}
              onChangeText={setRoomName}
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              style={styles.sheetInput}
              placeholder="Chill tracks with friends"
              placeholderTextColor={colors.textMuted}
              value={roomDesc}
              onChangeText={setRoomDesc}
            />

            <Text style={styles.label}>Privacy</Text>
            <View style={styles.toggleRow}>
              {(['PRIVATE', 'PUBLIC'] as const).map((opt) => {
                const active = privacy === opt;
                return (
                  <SpringPressable
                    key={opt}
                    containerStyle={styles.toggleCol}
                    style={[styles.toggleBtn, active && styles.toggleActive]}
                    onPress={() => setPrivacy(opt)}
                  >
                    <View style={styles.toggleInner}>
                      {opt === 'PRIVATE' ? (
                        <Lock color={active ? colors.accent : colors.textMuted} size={15} />
                      ) : (
                        <Globe color={active ? colors.success : colors.textMuted} size={15} />
                      )}
                      <Text
                        style={[
                          styles.toggleText,
                          active && { color: colors.text, fontWeight: '700' },
                        ]}
                      >
                        {opt === 'PRIVATE' ? 'Private' : 'Public'}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </View>

            <SpringPressable
              style={[styles.sheetPrimaryBtn, creating && styles.disabled, { marginTop: 20 }]}
              onPress={() => void handleCreate()}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.sheetPrimaryText}>Create Room</Text>
              )}
            </SpringPressable>
          </Animated.View>
        </Animated.View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 44 },

  /* Upper brand bar */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    position: 'relative',
  },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1.5,
    borderColor: 'rgba(96, 165, 250, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  onlineDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10B981',
    borderWidth: 2.5,
    borderColor: colors.bg,
  },

  /* Hero section */
  heroSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 26,
    minHeight: 150,
  },
  heroTextCol: {
    flex: 1,
    paddingRight: 4,
    zIndex: 2,
  },
  greetingLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'nowrap',
  },
  greetingText: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  greetingName: {
    color: '#4A90FF',
  },
  heroSubtitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#D2DAE6',
    marginTop: 8,
    letterSpacing: -0.1,
  },
  heroDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: '#8E9CB2',
    marginTop: 10,
    maxWidth: 225,
  },
  heroArtWrap: {
    width: 148,
    height: 156,
    marginRight: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Dual pill buttons */
  actionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    marginBottom: 28,
  },
  pillCol: {
    flex: 1,
    minWidth: 0,
  },
  createPillShadow: {
    borderRadius: 999,
    shadowColor: '#4F6EF7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  gradientBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  createPillInner: {
    width: '100%',
    height: 54,
    paddingHorizontal: 14,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  joinPillInner: {
    width: '100%',
    height: 54,
    paddingHorizontal: 14,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(28, 36, 50, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },

  /* Errors & sections */
  errorBox: {
    backgroundColor: 'rgba(251, 113, 133, 0.12)',
    borderColor: 'rgba(251, 113, 133, 0.35)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: '#FECDD3', fontSize: 13 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.2,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 92, 255, 0.18)',
  },
  countBadgeText: { fontSize: 12, fontWeight: '700', color: colors.primarySoft },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 26,
  },
  emptyCard: {
    padding: 22,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 2 },
  emptyText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  roomCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  roomTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roomBadgeIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomName: { fontSize: 16.5, fontWeight: '700', color: colors.text, letterSpacing: -0.2 },
  codeLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  roomCode: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'monospace',
    letterSpacing: 0.8,
  },
  enterArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 10,
    lineHeight: 18,
  },
  roomFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 13,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerLeft: { flexDirection: 'row', gap: 8 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  metaChipText: { fontSize: 11.5, fontWeight: '600', color: colors.textSecondary },
  ownerHandle: { fontSize: 12, color: colors.textMuted, fontWeight: '500' },

  /* Bottom sheets */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 4, 9, 0.78)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: colors.popoverSolid,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  sheetTitle: { fontSize: 21, fontWeight: '800', color: colors.text },
  sheetSub: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: colors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  sheetInput: {
    backgroundColor: 'rgba(4, 6, 11, 0.76)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14.5,
    color: colors.text,
    marginBottom: 14,
  },
  codeInput: {
    fontWeight: '700',
    letterSpacing: 1.4,
    fontFamily: 'monospace',
  },
  sheetPrimaryBtn: {
    backgroundColor: '#4F6EF7',
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4F6EF7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 6,
  },
  sheetPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleCol: { flex: 1, minWidth: 0 },
  toggleBtn: {
    width: '100%',
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(4, 6, 11, 0.65)',
  },
  toggleActive: {
    backgroundColor: 'rgba(124, 92, 255, 0.16)',
    borderColor: colors.primarySoft,
  },
  toggleInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
});
