import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Crown,
  ListMusic,
  LogOut,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  SkipForward,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AmbientBackdrop,
  AnimatedEqualizer,
  FadeSlideIn,
  GlassCard,
  LivePulseDot,
  SpringPressable,
} from '../components/Motion';
import { useActiveSession } from '../contexts/ActiveSessionContext';
import { formatTimeSeconds, searchYouTube } from '../services/api';
import { colors } from '../theme';
import type { YouTubeSearchResultItem } from '../types';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Room'>;
type ActiveTab = 'queue' | 'search' | 'members';

const TAB_KEYS: ActiveTab[] = ['queue', 'search', 'members'];
const PLAYER_H_MARGIN = 14;
const PLAYER_TOP_GAP = 10;

export function RoomScreen({ route, navigation }: Props) {
  const { roomCode, initialTab } = route.params;
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const {
    room,
    members,
    queueItems,
    authState,
    displayStatus,
    currentTime,
    duration,
    playbackError,
    isOwner,
    pipSupported,
    enterPip,
    loadingRoom,
    roomError,
    queueBusy,
    realtimeStatus,
    onlineCount,
    openRoom,
    leaveOrClearSession,
    setPlayerSlot,
    togglePlay,
    seekBy,
    skipNext,
    selectTrack,
    syncNow,
    addQueueItem,
    removeQueueItem,
    moveQueueItem,
    clearQueue,
    setRoomClosedListener,
  } = useActiveSession();

  const [headerBottom, setHeaderBottom] = useState(0);
  const [transitionDone, setTransitionDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<ActiveTab>(initialTab ?? 'queue');

  const slotWidth = Math.max(0, windowWidth - PLAYER_H_MARGIN * 2);
  // Accounts for 3px padding + 1px border on each side of visibleSlot around the 16:9 WebView
  const slotHeight = Math.round(Math.max(0, slotWidth - 8) * (9 / 16)) + 8;

  const [tabsWidth, setTabsWidth] = useState(0);
  const tabIndexAnim = useRef(new Animated.Value(TAB_KEYS.indexOf(initialTab ?? 'queue'))).current;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeSearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  // Open or resume the active session for this room code
  useEffect(() => {
    void openRoom(roomCode);
  }, [roomCode, openRoom]);

  // Honor initialTab when re-entered from bottom nav Search
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  // Navigate back if room is closed remotely
  useEffect(() => {
    setRoomClosedListener(() => {
      if (navigation.canGoBack()) navigation.goBack();
    });
    return () => setRoomClosedListener(null);
  }, [navigation, setRoomClosedListener]);

  // Hide player briefly during slide transition so it never overlaps the header while animating
  useEffect(() => {
    const unsubStart = navigation.addListener('transitionStart', () => setTransitionDone(false));
    const unsubEnd = navigation.addListener('transitionEnd', () => setTransitionDone(true));
    const fallback = setTimeout(() => setTransitionDone(true), 320);
    return () => {
      clearTimeout(fallback);
      unsubStart();
      unsubEnd();
    };
  }, [navigation]);

  // Deterministically align persistent WebView directly below the room header (no measureInWindow drift)
  useEffect(() => {
    if (!isFocused || !room || !transitionDone || headerBottom <= 0 || slotWidth <= 20) {
      setPlayerSlot(null);
      return;
    }
    setPlayerSlot({
      x: PLAYER_H_MARGIN,
      y: headerBottom + PLAYER_TOP_GAP,
      width: slotWidth,
      height: slotHeight,
    });
    return () => {
      setPlayerSlot(null);
    };
  }, [isFocused, room, transitionDone, headerBottom, slotWidth, slotHeight, setPlayerSlot]);

  useEffect(() => {
    Animated.spring(tabIndexAnim, {
      toValue: TAB_KEYS.indexOf(tab),
      damping: 20,
      stiffness: 220,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [tab, tabIndexAnim]);

  const handleSearch = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setSearching(true);
    try {
      const res = await searchYouTube(trimmed);
      setSearchResults(res.items);
    } catch (err) {
      Alert.alert('Search Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setSearching(false);
    }
  }, [searchQuery]);

  const handleAddQueue = useCallback(
    async (item: YouTubeSearchResultItem) => {
      const ok = await addQueueItem(item);
      if (ok) setTab('queue');
    },
    [addQueueItem],
  );

  const handleClearQueue = useCallback(() => {
    Alert.alert('Clear Queue', 'Remove all songs from the queue?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => void clearQueue(),
      },
    ]);
  }, [clearQueue]);

  const handleCopyInvite = useCallback(async () => {
    if (!room) return;
    await Clipboard.setStringAsync(room.inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [room]);

  const handleLeaveOrClose = useCallback(() => {
    if (!room) return;
    if (isOwner) {
      Alert.alert('Close Room', `Permanently close "${room.name}"?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close Room',
          style: 'destructive',
          onPress: () => {
            void leaveOrClearSession('close')
              .then(() => navigation.goBack())
              .catch(() => undefined);
          },
        },
      ]);
    } else {
      Alert.alert('Leave Room', `Leave "${room.name}"?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          onPress: () => {
            void leaveOrClearSession('leave')
              .then(() => navigation.goBack())
              .catch(() => undefined);
          },
        },
      ]);
    }
  }, [room, isOwner, leaveOrClearSession, navigation]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const isLocallyPlaying = displayStatus === 'PLAYING';
  const segmentWidth = tabsWidth > 0 ? (tabsWidth - 8) / 3 : 0;
  const indicatorTranslateX = tabIndexAnim.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, segmentWidth, segmentWidth * 2],
  });

  const statusTone = useMemo(() => {
    if (displayStatus === 'PLAYING') return colors.success;
    if (displayStatus === 'ERROR' || displayStatus === 'AUTOPLAY_BLOCKED') return colors.rose;
    if (displayStatus === 'BUFFERING' || displayStatus === 'SYNCING') return colors.cyan;
    return colors.primarySoft;
  }, [displayStatus]);

  const isLoadingThisRoom =
    loadingRoom && (!room || room.code.toUpperCase() !== roomCode.toUpperCase());

  if (isLoadingThisRoom) {
    return (
      <View style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <AmbientBackdrop accent="violet" />
        <ActivityIndicator color={colors.primarySoft} size="large" />
        <Text style={styles.mutedText}>Tuning into room...</Text>
      </View>
    );
  }

  if (!room) {
    return (
      <View style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <AmbientBackdrop accent="violet" />
        <Text style={styles.errorTitle}>Room unavailable</Text>
        <Text style={styles.mutedText}>{roomError ?? 'Room not found.'}</Text>
        <SpringPressable style={styles.syncPill} onPress={() => navigation.goBack()}>
          <Text style={styles.syncPillText}>Back to Studio</Text>
        </SpringPressable>
      </View>
    );
  }

  return (
    <View style={[styles.safe, { paddingTop: insets.top }]}>
      <AmbientBackdrop accent="violet" />

      {/* Floating glass pill header — exact bottom edge drives player slot Y */}
      <View
        style={styles.headerPill}
        onLayout={(e) => {
          const nextBottom = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
          if (Math.abs(nextBottom - headerBottom) > 0.5) {
            setHeaderBottom(nextBottom);
          }
        }}
      >
        <SpringPressable style={styles.iconCircle} onPress={() => navigation.goBack()}>
          <ArrowLeft color={colors.text} size={18} />
        </SpringPressable>
        <View style={styles.flex}>
          <Text style={styles.roomTitle} numberOfLines={1}>
            {room.name}
          </Text>
          <View style={styles.statusRow}>
            <LivePulseDot
              color={realtimeStatus === 'connected' ? colors.success : colors.warning}
              active={realtimeStatus === 'connected'}
            />
            <Text style={styles.statusText}>
              {realtimeStatus === 'connected' ? 'Live Sync' : realtimeStatus}
              {onlineCount !== null ? ` · ${onlineCount} here` : ''}
            </Text>
          </View>
        </View>
        {pipSupported ? (
          <SpringPressable
            style={styles.iconCircle}
            onPress={() => {
              enterPip();
            }}
            accessibilityLabel="Enter Picture-in-Picture"
          >
            <PictureInPicture2 color={colors.cyan} size={16} />
          </SpringPressable>
        ) : null}
        <SpringPressable style={styles.iconCircle} onPress={() => void handleCopyInvite()}>
          {copied ? (
            <Check color={colors.success} size={16} />
          ) : (
            <Copy color={colors.primarySoft} size={16} />
          )}
        </SpringPressable>
        <SpringPressable style={styles.iconCircle} onPress={handleLeaveOrClose}>
          {isOwner ? (
            <Trash2 color={colors.rose} size={16} />
          ) : (
            <LogOut color={colors.textSecondary} size={16} />
          )}
        </SpringPressable>
      </View>

      {/* Pinned player slot spacer — matches exact dimensions of persistent YouTube WebView */}
      <View
        style={[
          styles.playerSlotPlaceholder,
          { height: slotHeight, marginTop: PLAYER_TOP_GAP },
        ]}
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {displayStatus === 'AUTOPLAY_BLOCKED' ? (
          <FadeSlideIn delay={20}>
            <SpringPressable style={styles.enableBanner} onPress={() => void syncNow()}>
              <Play color="#FFFFFF" size={16} fill="#FFFFFF" />
              <Text style={styles.enableBannerText}>Enable Synchronized Playback</Text>
            </SpringPressable>
          </FadeSlideIn>
        ) : null}

        {/* Now Playing Studio Glass Card */}
        <FadeSlideIn delay={60} offset={16}>
          <GlassCard style={styles.playerCard}>
            <View style={styles.trackRow}>
              <View style={styles.eqWrap}>
                <AnimatedEqualizer
                  playing={isLocallyPlaying}
                  color={colors.primarySoft}
                  height={22}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.trackTitle} numberOfLines={1}>
                  {authState?.title ?? 'Ready to spin'}
                </Text>
                <Text style={styles.trackArtist} numberOfLines={1}>
                  {authState?.channelTitle ?? 'Search YouTube below to start'}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    borderColor: `${statusTone}55`,
                    backgroundColor: `${statusTone}1A`,
                  },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: statusTone }]}>
                  {displayStatus.replace(/_/g, ' ')}
                </Text>
              </View>
            </View>

            {playbackError ? <Text style={styles.errInline}>{playbackError}</Text> : null}

            {/* Glowing progress bar with thumb */}
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${progressPct}%`, backgroundColor: colors.primarySoft },
                  ]}
                />
              </View>
              <View
                style={[
                  styles.progressThumb,
                  { left: `${Math.min(97, Math.max(0, progressPct))}%` },
                ]}
              />
            </View>
            <View style={styles.timeRow}>
              <Text style={styles.timeText}>{formatTimeSeconds(currentTime)}</Text>
              <Text style={styles.timeText}>{formatTimeSeconds(duration)}</Text>
            </View>

            {/* Studio transport controls */}
            <View style={styles.controlsRow}>
              {isOwner ? (
                <View style={styles.ownerControls}>
                  <SpringPressable style={styles.ctrlBtn} onPress={() => void seekBy(-15)}>
                    <RotateCcw color={colors.textSecondary} size={14} />
                    <Text style={styles.ctrlText}>15</Text>
                  </SpringPressable>

                  <SpringPressable
                    style={styles.playMainBtn}
                    scaleTo={0.91}
                    onPress={() => void togglePlay()}
                  >
                    {authState?.status === 'PLAYING' ? (
                      <Pause color="#FFFFFF" size={22} fill="#FFFFFF" />
                    ) : (
                      <Play color="#FFFFFF" size={22} fill="#FFFFFF" style={{ marginLeft: 2 }} />
                    )}
                  </SpringPressable>

                  <SpringPressable style={styles.ctrlBtn} onPress={() => void seekBy(15)}>
                    <Text style={styles.ctrlText}>15</Text>
                    <RotateCw color={colors.textSecondary} size={14} />
                  </SpringPressable>

                  <SpringPressable style={styles.ctrlBtn} onPress={() => void skipNext()}>
                    <SkipForward color={colors.text} size={16} />
                  </SpringPressable>
                </View>
              ) : (
                <View style={styles.memberHintPill}>
                  <Crown color={colors.accent} size={12} />
                  <Text style={styles.memberHintText}>Host controls playback</Text>
                </View>
              )}

              <SpringPressable style={styles.syncPill} onPress={() => void syncNow()}>
                <RefreshCw color={colors.cyan} size={13} />
                <Text style={styles.syncPillText}>Sync</Text>
              </SpringPressable>
            </View>
          </GlassCard>
        </FadeSlideIn>

        {/* Animated sliding segmented control */}
        <View
          style={styles.tabsTrack}
          onLayout={(e) => setTabsWidth(e.nativeEvent.layout.width)}
        >
          {segmentWidth > 0 ? (
            <Animated.View
              style={[
                styles.tabSlider,
                {
                  width: segmentWidth,
                  transform: [{ translateX: indicatorTranslateX }],
                },
              ]}
            />
          ) : null}
          {([
            ['queue', `Queue (${queueItems.length})`, ListMusic],
            ['search', 'Search', Search],
            ['members', `Members (${members.length})`, Users],
          ] as const).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <SpringPressable
                key={key}
                style={styles.tabBtn}
                scaleTo={0.95}
                onPress={() => setTab(key)}
              >
                <Icon color={active ? '#FFFFFF' : colors.textMuted} size={14} />
                <Text
                  style={[styles.tabText, active && styles.tabTextActive]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </SpringPressable>
            );
          })}
        </View>

        {/* Animated tab content */}
        <FadeSlideIn key={tab} delay={0} offset={10}>
          {tab === 'queue' ? (
            <GlassCard style={styles.sectionCard}>
              {isOwner && queueItems.length > 0 ? (
                <SpringPressable style={styles.clearBtn} onPress={handleClearQueue}>
                  <Trash2 color={colors.rose} size={12} />
                  <Text style={styles.clearBtnText}>Clear Queue</Text>
                </SpringPressable>
              ) : null}

              {queueItems.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <ListMusic color={colors.textMuted} size={26} />
                  <Text style={styles.emptyTitle}>Queue is empty</Text>
                  <Text style={styles.emptyText}>
                    Tap Search to find songs and line them up together.
                  </Text>
                </View>
              ) : (
                queueItems.map((item, idx) => (
                  <View key={item.id} style={styles.itemRow}>
                    <View style={styles.indexBadge}>
                      <Text style={styles.indexText}>{idx + 1}</Text>
                    </View>
                    {item.thumbnailUrl ? (
                      <Image source={{ uri: item.thumbnailUrl }} style={styles.thumb} />
                    ) : null}
                    <View style={styles.flex}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={1}>
                        {item.channelTitle} · @{item.addedBy.username}
                      </Text>
                    </View>
                    {isOwner ? (
                      <View style={styles.rowActions}>
                        <SpringPressable
                          style={styles.tinyBtn}
                          disabled={queueBusy || idx === 0}
                          onPress={() => void moveQueueItem(idx, -1)}
                        >
                          <ArrowUp
                            color={idx === 0 ? colors.textMuted : colors.textSecondary}
                            size={14}
                          />
                        </SpringPressable>
                        <SpringPressable
                          style={styles.tinyBtn}
                          disabled={queueBusy || idx === queueItems.length - 1}
                          onPress={() => void moveQueueItem(idx, 1)}
                        >
                          <ArrowDown
                            color={
                              idx === queueItems.length - 1
                                ? colors.textMuted
                                : colors.textSecondary
                            }
                            size={14}
                          />
                        </SpringPressable>
                      </View>
                    ) : null}
                    {item.canRemove ? (
                      <SpringPressable
                        style={styles.tinyBtn}
                        disabled={queueBusy}
                        onPress={() => void removeQueueItem(item.id)}
                      >
                        <X color={colors.rose} size={15} />
                      </SpringPressable>
                    ) : null}
                  </View>
                ))
              )}
            </GlassCard>
          ) : null}

          {tab === 'search' ? (
            <GlassCard style={styles.sectionCard}>
              <View style={styles.searchRow}>
                <TextInput
                  style={[styles.searchInput, styles.flex]}
                  placeholder="Search songs, artists, albums..."
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onSubmitEditing={() => void handleSearch()}
                  returnKeyType="search"
                />
                <SpringPressable style={styles.searchGo} onPress={() => void handleSearch()}>
                  {searching ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Search color="#FFFFFF" size={17} />
                  )}
                </SpringPressable>
              </View>

              {searchResults.length === 0 && !searching ? (
                <View style={styles.emptyWrap}>
                  <Search color={colors.textMuted} size={24} />
                  <Text style={styles.emptyText}>Search YouTube to play or queue music.</Text>
                </View>
              ) : (
                searchResults.map((item) => (
                  <View key={item.videoId} style={styles.itemRow}>
                    <SpringPressable
                      style={styles.searchHit}
                      scaleTo={0.98}
                      onPress={() => void selectTrack(item)}
                    >
                      <Image source={{ uri: item.thumbnailUrl }} style={styles.thumb} />
                      <View style={styles.flex}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {item.channelTitle}
                          {item.durationFormatted ? ` · ${item.durationFormatted}` : ''}
                        </Text>
                      </View>
                    </SpringPressable>
                    <SpringPressable
                      style={styles.queueAddBtn}
                      disabled={queueBusy}
                      onPress={() => void handleAddQueue(item)}
                    >
                      <Plus color={colors.cyan} size={13} />
                      <Text style={styles.queueAddText}>Queue</Text>
                    </SpringPressable>
                  </View>
                ))
              )}
            </GlassCard>
          ) : null}

          {tab === 'members' ? (
            <GlassCard style={styles.sectionCard}>
              {members.map((m) => (
                <View key={m.username} style={styles.memberItem}>
                  <View
                    style={[
                      styles.memberAvatar,
                      m.role === 'OWNER' && styles.memberAvatarOwner,
                    ]}
                  >
                    <Text style={styles.memberInitial}>
                      {m.displayName.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitle}>{m.displayName}</Text>
                    <Text style={styles.itemSub}>@{m.username}</Text>
                  </View>
                  {m.role === 'OWNER' ? (
                    <View style={styles.ownerPill}>
                      <Crown color={colors.accent} size={11} />
                      <Text style={styles.ownerPillText}>Host</Text>
                    </View>
                  ) : (
                    <View style={styles.listenerPill}>
                      <Text style={styles.listenerPillText}>Listener</Text>
                    </View>
                  )}
                </View>
              ))}
            </GlassCard>
          ) : null}
        </FadeSlideIn>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 20,
  },
  mutedText: { color: colors.textSecondary, fontSize: 14 },
  errorTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  headerPill: {
    marginHorizontal: PLAYER_H_MARGIN,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 20,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomTitle: { color: colors.text, fontSize: 15, fontWeight: '700', letterSpacing: -0.2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusText: { color: colors.textSecondary, fontSize: 11, fontWeight: '500' },
  playerSlotPlaceholder: {
    marginHorizontal: PLAYER_H_MARGIN,
    marginBottom: 10,
    borderRadius: 22,
    backgroundColor: 'rgba(124, 92, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.2)',
  },
  scroll: { paddingHorizontal: PLAYER_H_MARGIN, paddingTop: 2, gap: 12 },
  enableBanner: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 6,
  },
  enableBannerText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  playerCard: { padding: 16 },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  eqWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackTitle: { color: colors.text, fontSize: 15.5, fontWeight: '700', letterSpacing: -0.2 },
  trackArtist: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  errInline: { color: colors.rose, fontSize: 12, marginTop: 8 },
  progressWrap: {
    position: 'relative',
    justifyContent: 'center',
    height: 16,
    marginTop: 14,
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3 },
  progressThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: colors.primary,
    shadowColor: colors.primarySoft,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 6,
    elevation: 4,
  },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  timeText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  ownerControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playMainBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 8,
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  ctrlText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  memberHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 146, 60, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.28)',
  },
  memberHintText: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  syncPillText: { color: colors.cyan, fontSize: 12.5, fontWeight: '700' },
  tabsTrack: {
    flexDirection: 'row',
    position: 'relative',
    padding: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(19, 25, 38, 0.85)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  tabSlider: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    zIndex: 1,
  },
  tabText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF', fontWeight: '700' },
  sectionCard: { padding: 13, gap: 9 },
  clearBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 113, 133, 0.1)',
  },
  clearBtnText: { color: colors.rose, fontSize: 11.5, fontWeight: '700' },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 26,
    gap: 6,
  },
  emptyTitle: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 2 },
  emptyText: { color: colors.textMuted, fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: 'rgba(4, 6, 11, 0.65)',
    borderWidth: 1,
    borderColor: colors.border,
    padding: 9,
    borderRadius: 15,
  },
  indexBadge: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: { color: colors.primarySoft, fontSize: 11, fontWeight: '700' },
  thumb: { width: 60, height: 38, borderRadius: 8, backgroundColor: colors.surface },
  itemTitle: { color: colors.text, fontSize: 13.5, fontWeight: '600' },
  itemSub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  tinyBtn: { padding: 6 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  searchInput: {
    backgroundColor: 'rgba(4, 6, 11, 0.78)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: colors.text,
    fontSize: 14,
  },
  searchGo: {
    backgroundColor: colors.primary,
    width: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  searchHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  queueAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  queueAddText: { color: colors.cyan, fontSize: 11.5, fontWeight: '700' },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: 'rgba(4, 6, 11, 0.5)',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarOwner: {
    backgroundColor: 'rgba(124, 92, 255, 0.24)',
    borderColor: 'rgba(167, 139, 250, 0.5)',
  },
  memberInitial: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  ownerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(251, 146, 60, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.3)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ownerPillText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  listenerPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  listenerPillText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
});
