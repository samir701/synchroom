import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Eye, EyeOff, Lock, Mail, Radio, Sparkles } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AmbientBackdrop,
  FadeSlideIn,
  GlassCard,
  SpringPressable,
} from '../components/Motion';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme';
import type { RootStackParamList } from '../../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const haloScale = useRef(new Animated.Value(0.95)).current;
  const haloOpacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(haloScale, {
            toValue: 1.24,
            duration: 2100,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(haloScale, {
            toValue: 0.95,
            duration: 2100,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(haloOpacity, {
            toValue: 0.08,
            duration: 2100,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(haloOpacity, {
            toValue: 0.35,
            duration: 2100,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [haloOpacity, haloScale]);

  async function handleLogin() {
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <AmbientBackdrop accent="violet" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeSlideIn delay={40} style={styles.brand}>
            <View style={styles.emblemWrap}>
              <Animated.View
                style={[
                  styles.emblemHalo,
                  { opacity: haloOpacity, transform: [{ scale: haloScale }] },
                ]}
              />
              <View style={styles.emblemRing}>
                <View style={styles.logoBox}>
                  <Radio color="#FFFFFF" size={28} />
                </View>
              </View>
            </View>

            <View style={styles.kickerPill}>
              <Sparkles color={colors.cyan} size={11} />
              <Text style={styles.kickerText}>OBSIDIAN STUDIO MOBILE</Text>
            </View>

            <Text style={styles.brandTitle}>
              Sync<Text style={styles.brandAccent}>Room</Text>
            </Text>
            <Text style={styles.tagline}>
              Real-time listening rooms, synced to the millisecond.
            </Text>
          </FadeSlideIn>

          <FadeSlideIn delay={140} offset={24}>
            <GlassCard style={styles.card}>
              <Text style={styles.heading}>Welcome back</Text>
              <Text style={styles.sub}>Sign in to jump back into your rooms.</Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Email address</Text>
              <View
                style={[
                  styles.inputWrap,
                  focused === 'email' && styles.inputWrapFocused,
                ]}
              >
                <Mail
                  color={focused === 'email' ? colors.primarySoft : colors.textMuted}
                  size={17}
                />
                <TextInput
                  style={styles.input}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                  editable={!loading}
                />
              </View>

              <Text style={styles.label}>Password</Text>
              <View
                style={[
                  styles.inputWrap,
                  focused === 'password' && styles.inputWrapFocused,
                ]}
              >
                <Lock
                  color={focused === 'password' ? colors.primarySoft : colors.textMuted}
                  size={17}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  editable={!loading}
                  onSubmitEditing={() => void handleLogin()}
                  returnKeyType="go"
                />
                <Pressable
                  hitSlop={10}
                  onPress={() => setShowPassword((prev) => !prev)}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff color={colors.textSecondary} size={17} />
                  ) : (
                    <Eye color={colors.textMuted} size={17} />
                  )}
                </Pressable>
              </View>

              <SpringPressable
                style={[styles.primaryBtn, loading && styles.disabled]}
                onPress={() => void handleLogin()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={styles.primaryBtnText}>Enter Studio</Text>
                    <ArrowRight color="#FFFFFF" size={18} />
                  </View>
                )}
              </SpringPressable>
            </GlassCard>
          </FadeSlideIn>

          <FadeSlideIn delay={240} offset={14} style={styles.footer}>
            <SpringPressable
              style={styles.switchPill}
              onPress={() => navigation.navigate('Register')}
              disabled={loading}
              scaleTo={0.97}
            >
              <Text style={styles.linkText}>
                New to SyncRoom? <Text style={styles.linkAccent}>Create account</Text>
              </Text>
            </SpringPressable>
          </FadeSlideIn>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  brand: { alignItems: 'center', marginBottom: 28 },
  emblemWrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emblemHalo: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: colors.primary,
  },
  emblemRing: {
    width: 74,
    height: 74,
    borderRadius: 26,
    padding: 5,
    backgroundColor: 'rgba(124, 92, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
  },
  kickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    marginBottom: 10,
  },
  kickerText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: colors.cyan,
  },
  brandTitle: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: colors.text,
  },
  brandAccent: { color: colors.primarySoft },
  tagline: {
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 270,
    lineHeight: 20,
  },
  card: {
    padding: 22,
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  sub: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 4,
    marginBottom: 20,
  },
  errorBox: {
    backgroundColor: 'rgba(251, 113, 133, 0.12)',
    borderColor: 'rgba(251, 113, 133, 0.35)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  errorText: { color: '#FECDD3', fontSize: 13, lineHeight: 18 },
  label: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.textSecondary,
    marginBottom: 7,
    textTransform: 'uppercase',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(4, 6, 11, 0.72)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  inputWrapFocused: {
    borderColor: colors.primarySoft,
    backgroundColor: 'rgba(124, 92, 255, 0.08)',
  },
  input: {
    flex: 1,
    paddingVertical: 13,
    fontSize: 15,
    color: colors.text,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.42,
    shadowRadius: 16,
    elevation: 8,
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  disabled: { opacity: 0.65 },
  footer: { alignItems: 'center', marginTop: 20 },
  switchPill: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkText: { color: colors.textSecondary, fontSize: 13.5 },
  linkAccent: { color: colors.cyan, fontWeight: '700' },
});
