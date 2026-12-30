import { useEffect, useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  BadgeCheck,
  LogOut,
  Mail,
  Radio,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AmbientBackdrop,
  FadeSlideIn,
  GlassCard,
  LivePulseDot,
  SpringPressable,
} from '../components/Motion';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

export function ProfileScreen({ navigation }: Props) {
  const { appUser, user, signOut } = useAuth();
  const displayName = appUser?.profile?.displayName ?? user?.email?.split('@')[0] ?? 'Listener';
  const initials = displayName.slice(0, 2).toUpperCase();
  const emailVerified = Boolean(user?.email_confirmed_at);

  const auraScale = useRef(new Animated.Value(0.94)).current;
  const auraOpacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(auraScale, {
            toValue: 1.18,
            duration: 2400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(auraScale, {
            toValue: 0.94,
            duration: 2400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(auraOpacity, {
            toValue: 0.14,
            duration: 2400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(auraOpacity, {
            toValue: 0.4,
            duration: 2400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [auraOpacity, auraScale]);

  return (
    <SafeAreaView style={styles.safe}>
      <AmbientBackdrop accent="violet" />

      <View style={styles.headerPill}>
        <SpringPressable style={styles.backBtn} onPress={() => navigation.goBack()}>
          <ArrowLeft color={colors.text} size={18} />
        </SpringPressable>
        <Text style={styles.headerTitle}>Studio Profile</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <FadeSlideIn delay={40}>
          <GlassCard style={styles.heroCard}>
            <View style={styles.avatarWrap}>
              <Animated.View
                style={[
                  styles.avatarAura,
                  { opacity: auraOpacity, transform: [{ scale: auraScale }] },
                ]}
              />
              <View style={styles.avatarOuterRing}>
                <View style={styles.avatarCore}>
                  {initials ? (
                    <Text style={styles.avatarInitials}>{initials}</Text>
                  ) : (
                    <UserIcon color="#FFFFFF" size={30} />
                  )}
                </View>
              </View>
            </View>

            <Text style={styles.name}>{displayName}</Text>
            {appUser?.profile?.username ? (
              <View style={styles.handlePill}>
                <Text style={styles.username}>@{appUser.profile.username}</Text>
              </View>
            ) : null}

            <View style={styles.chipRow}>
              <View style={styles.statusChip}>
                <LivePulseDot color={colors.success} />
                <Text style={[styles.chipText, { color: colors.success }]}>Active</Text>
              </View>
              <View
                style={[
                  styles.statusChip,
                  {
                    backgroundColor: emailVerified
                      ? 'rgba(56, 189, 248, 0.12)'
                      : 'rgba(251, 191, 36, 0.12)',
                    borderColor: emailVerified
                      ? 'rgba(56, 189, 248, 0.3)'
                      : 'rgba(251, 191, 36, 0.3)',
                  },
                ]}
              >
                <BadgeCheck
                  color={emailVerified ? colors.cyan : colors.warning}
                  size={13}
                />
                <Text
                  style={[
                    styles.chipText,
                    { color: emailVerified ? colors.cyan : colors.warning },
                  ]}
                >
                  {emailVerified ? 'Verified' : 'Unverified'}
                </Text>
              </View>
            </View>
          </GlassCard>
        </FadeSlideIn>

        <FadeSlideIn delay={130}>
          <GlassCard style={styles.infoCard}>
            <Text style={styles.sectionLabel}>ACCOUNT DETAILS</Text>

            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <Mail color={colors.primarySoft} size={16} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.infoTitle}>Email</Text>
                <Text style={styles.infoValue}>{appUser?.email ?? user?.email}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={[styles.infoIcon, { backgroundColor: 'rgba(56, 189, 248, 0.14)' }]}>
                <Radio color={colors.cyan} size={16} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.infoTitle}>Sync Engine</Text>
                <Text style={styles.infoValue}>Supabase Realtime · Cross-Platform</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={[styles.infoIcon, { backgroundColor: 'rgba(52, 211, 153, 0.14)' }]}>
                <ShieldCheck color={colors.success} size={16} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.infoTitle}>Session Security</Text>
                <Text style={styles.infoValue}>Encrypted token persistence enabled</Text>
              </View>
            </View>
          </GlassCard>
        </FadeSlideIn>

        <FadeSlideIn delay={210}>
          <SpringPressable style={styles.logoutBtn} onPress={() => void signOut()}>
            <LogOut color={colors.rose} size={18} />
            <Text style={styles.logoutText}>Sign Out</Text>
          </SpringPressable>
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  headerPill: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.text, letterSpacing: 0.2 },
  headerSpacer: { width: 38 },
  container: { padding: 16, gap: 14, paddingBottom: 190 },
  heroCard: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  avatarWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  avatarAura: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.primary,
  },
  avatarOuterRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    padding: 5,
    backgroundColor: 'rgba(124, 92, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCore: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.48,
    shadowRadius: 14,
    elevation: 8,
  },
  avatarInitials: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  name: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  handlePill: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.25)',
  },
  username: { fontSize: 13, fontWeight: '600', color: colors.primarySoft },
  chipRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.28)',
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  infoCard: { padding: 18 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: colors.textMuted,
    marginBottom: 14,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(124, 92, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { fontSize: 11.5, color: colors.textMuted, fontWeight: '600' },
  infoValue: { fontSize: 14, color: colors.text, fontWeight: '600', marginTop: 2 },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 13,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.35)',
    backgroundColor: 'rgba(251, 113, 133, 0.1)',
  },
  logoutText: { color: colors.rose, fontSize: 15, fontWeight: '700' },
});
