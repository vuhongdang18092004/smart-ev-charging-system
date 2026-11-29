import { router, type Href, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { ApiError, authErrorMessage } from '@/src/lib/api/apiError';
import { useAuth } from '@/src/providers/AuthProvider';
import { AuthHeading } from '../components/AuthHeading';
import { useAuthForm } from '../hooks/useAuthForm';
import { loginSchema, registrationSchema } from '../schemas/authSchemas';
import { authService } from '../services/authService';
import { clearChallenge, readChallenge, saveChallenge } from '../services/challengeStorage';

const verificationRoute = '/verify-otp' satisfies Href;

export function CredentialsScreen({ mode }: { mode: 'login' | 'register' }) {
  const params = useLocalSearchParams<{ result?: string }>();
  const { control, setValue, getValues } = useForm({
    defaultValues: { email: '', password: '', confirmation: '', name: '' },
  });
  const { email = '', password = '', confirmation = '', name = '' } = useWatch({ control });
  const [canResume, setCanResume] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const { login, state } = useAuth();
  const { busy, error, submit } = useAuthForm();
  const registering = mode === 'register';

  useEffect(() => {
    if (registering) return;
    let active = true;
    void readChallenge().then((challenge) => {
      if (active) setCanResume(Boolean(challenge));
    }, (failure: unknown) => {
      if (active) setPendingError(authErrorMessage(failure));
    });
    return () => { active = false; };
  }, [registering]);

  async function send() {
    const { email, name, password, confirmation } = getValues();
    if (registering && confirmation !== password) return;
    if (registering) {
      const fields = registrationSchema.parse({ email, name, password });
      await authService.register(fields);
      await saveChallenge({ email: fields.email, kind: 'verify', sentAt: Date.now() });
      router.replace(verificationRoute);
      return;
    }
    const fields = loginSchema.parse({ email, password });
    try {
      await login(fields);
      await clearChallenge().catch((failure: unknown) => setPendingError(authErrorMessage(failure)));
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'error.email-verification-required') {
        const current = await readChallenge();
        if (current?.email.toLowerCase() !== fields.email.toLowerCase() || current.kind !== 'verify') {
          await saveChallenge({ email: fields.email, kind: 'verify', sentAt: 0 });
        }
        router.push(verificationRoute);
        return;
      }
      throw failure;
    }
  }

  return (
    <KeyboardAwareScreen>
      <AuthHeading title={registering ? 'Đăng ký tài khoản' : AUTH_COPY.app} alignStart={registering}
        icon={registering ? 'car-sport-outline' : 'flash'}
        description={registering ? 'Gia nhập mạng lưới sạc xe điện thông minh' : 'Tìm trạm sạc thông minh'} />



      {params.result === 'verified' && <ThemedText accessibilityLiveRegion="polite">{AUTH_COPY.verified}</ThemedText>}
      {params.result === 'reset' && <ThemedText accessibilityLiveRegion="polite">{AUTH_COPY.passwordUpdated}</ThemedText>}
      {state.status === 'anonymous' && state.notice === 'offline-logout' &&
        <ThemedText accessibilityRole="alert">{AUTH_COPY.signedOutOffline}</ThemedText>}
      {registering && <BaseInput label={AUTH_COPY.name} icon="person-outline" value={name} onChangeText={(value) => setValue('name', value)} autoComplete="name" maxLength={100} />}
      <BaseInput label={AUTH_COPY.email} icon="mail-outline" placeholder="driver@example.com" value={email} onChangeText={(value) => setValue('email', value)} keyboardType="email-address"
        autoComplete="email" autoCapitalize="none" autoCorrect={false} maxLength={255} />
      <BaseInput label={AUTH_COPY.password} icon="lock-closed-outline" placeholder="Nhập mật khẩu" value={password} onChangeText={(value) => setValue('password', value)} secureTextEntry
        autoComplete={registering ? 'new-password' : 'current-password'} maxLength={72} />
      {registering && <BaseInput label="Xác nhận mật khẩu" icon="lock-closed-outline" value={confirmation}
        onChangeText={(value) => setValue('confirmation', value)} secureTextEntry autoComplete="new-password" maxLength={72} />}
      {registering && confirmation.length > 0 && confirmation !== password &&
        <ThemedText accessibilityRole="alert">Mật khẩu xác nhận chưa khớp.</ThemedText>}
      {(error || pendingError) && <ThemedText accessibilityRole="alert">{error || pendingError}</ThemedText>}
      {!registering && <BaseButton secondary disabled={busy} label="Quên mật khẩu?" onPress={() => router.push('/forgot-password')} />}
      <BaseButton label={busy ? AUTH_COPY.submitting : registering ? AUTH_COPY.register : AUTH_COPY.login}
        icon="arrow-forward" disabled={busy || (registering && (!confirmation || confirmation !== password))} onPress={() => void submit(send)} />
      {registering ? <BaseButton secondary disabled={busy} label={AUTH_COPY.back} onPress={() => router.replace('/login')} /> : <>
        <BaseButton secondary disabled={busy} label={AUTH_COPY.register} onPress={() => router.push('/register')} />
        {canResume && <BaseButton secondary disabled={busy} label={AUTH_COPY.verify} onPress={() => router.push(verificationRoute)} />}
      </>}
    </KeyboardAwareScreen>
  );
}
