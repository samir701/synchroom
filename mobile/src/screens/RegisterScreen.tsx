import { useState } from 'react';
import {
  ActivityIndicator,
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
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from 'lucide-react-native';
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

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>;
type FieldKey = 'displayName' | 'username' | 'email' | 'password' | 'confirm';

export function RegisterScreen({ navigation }: Props) {
  const { signUp } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<FieldKey | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleRegister() {
    setError(null);
    setNotice(null);
    if (!email.trim() || password.length < 8) {
      setError('Enter a valid email and a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const result = await signUp({ email, password, displayName, username });
      if (result.requiresEmailVerification) {
        setNotice('Account created! Please check your email to verify, then sign in.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <AmbientBackdrop accent="cyan" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <SpringPressable
            style={styles.backPill}
            onPress={() => navigation.goBack()}
            accessibilityLabel="Back to sign in"
          >
            <ArrowLeft color={colors.text} size={18} />
          </SpringPressable>
          <Text style={styles.topTag}>CREATE PROFILE</Text>
          <View style={styles.topSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeSlideIn delay={40} style={styles.hero}>
            <Text style={styles.heading}>Join the studio</Text>
            <Text style={styles.sub}>
              One account across Android and web, synced seamlessly.
            </Text>
          </FadeSlideIn>

          <FadeSlideIn delay={130} offset={24}>
            <GlassCard style={styles.card}>
              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
              {notice ? (
                <View style={styles.successBox}>
                  <Text style={styles.successText}>{notice}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Display Name</Text>
              <View style={[styles.inputWrap, focused === 'displayName' && styles.inputFocus]}>
                <User
                  color={focused === 'displayName' ? colors.cyan : colors.textMuted}
                  size={16}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Alex"
                  placeholderTextColor={colors.textMuted}
                  value={displayName}
                  onChangeText={setDisplayName}
                  onFocus={() => setFocused('displayName')}
                  onBlur={() => setFocused(null)}
                />
              </View>

              <Text style={styles.label}>Username</Text>
              <View style={[styles.inputWrap, focused === 'username' && styles.inputFocus]}>
                <AtSign
                  color={focused === 'username' ? colors.cyan : colors.textMuted}
                  size={16}
                />
                <TextInput
                  style={styles.input}
                  placeholder="alex_music"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocused('username')}
                  onBlur={() => setFocused(null)}
                />
              </View>

              <Text style={styles.label}>Email</Text>
              <View style={[styles.inputWrap, focused === 'email' && styles.inputFocus]}>
                <Mail
                  color={focused === 'email' ? colors.cyan : colors.textMuted}
                  size={16}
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
                />
              </View>

              <Text style={styles.label}>Password</Text>
              <View style={[styles.inputWrap, focused === 'password' && styles.inputFocus]}>
                <Lock
                  color={focused === 'password' ? colors.cyan : colors.textMuted}
                  size={16}
                />
                <TextInput
                  style={styles.input}
                  placeholder="At least 8 characters"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                />
                <Pressable hitSlop={10} onPress={() => setShowPassword((prev) => !prev)}>
                  {showPassword ? (
                    <EyeOff color={colors.textSecondary} size={16} />
                  ) : (
                    <Eye color={colors.textMuted} size={16} />
                  )}
                </Pressable>
              </View>

              <Text style={styles.label}>Confirm Password</Text>
              <View style={[styles.inputWrap, focused === 'confirm' && styles.inputFocus]}>
                <Lock
                  color={focused === 'confirm' ? colors.cyan : colors.textMuted}
                  size={16}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Repeat password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onFocus={() => setFocused('confirm')}
                  onBlur={() => setFocused(null)}
                  onSubmitEditing={() => void handleRegister()}
                  returnKeyType="done"
                />
              </View>

              <SpringPressable
                style={[styles.primaryBtn, loading && styles.disabled]}
                onPress={() => void handleRegister()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={styles.primaryBtnText}>Create Account</Text>
                    <ArrowRight color="#FFFFFF" size={18} />
                  </View>
                )}
              </SpringPressable>
            </GlassCard>
          </FadeSlideIn>

          <FadeSlideIn delay={220} offset={12} style={styles.footer}>
            <SpringPressable style={styles.switchPill} onPress={() => navigation.goBack()}>
              <Text style={styles.linkText}>
                Already a member? <Text style={styles.linkAccent}>Sign In</Text>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: colors.cyan,
  },
  topSpacer: { width: 40 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 32 },
  hero: { marginBottom: 18, paddingHorizontal: 4 },
  heading: { fontSize: 28, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  sub: { fontSize: 13.5, color: colors.textSecondary, marginTop: 4, lineHeight: 20 },
  card: { padding: 20 },
  errorBox: {
    backgroundColor: 'rgba(251, 113, 133, 0.12)',
    borderColor: 'rgba(251, 113, 133, 0.35)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: '#FECDD3', fontSize: 13, lineHeight: 18 },
  successBox: {
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderColor: 'rgba(52, 211, 153, 0.35)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  successText: { color: '#A7F3D0', fontSize: 13, lineHeight: 18 },
  label: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: colors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(4, 6, 11, 0.72)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    marginBottom: 13,
  },
  inputFocus: {
    borderColor: colors.cyan,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14.5,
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
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.65 },
  footer: { alignItems: 'center', marginTop: 18 },
  switchPill: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkText: { color: colors.textSecondary, fontSize: 13.5 },
  linkAccent: { color: colors.primarySoft, fontWeight: '700' },
});
