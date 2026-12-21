import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BaseButton } from '@/src/components/base/BaseButton';
import { AuthField, invalidEmail, passwordHint } from '../components/AuthField';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { authErrorMessage } from '@/src/lib/api/apiError';
import { AuthAlert, AuthHeading } from '../components/AuthHeading';
import { OtpInput } from '../components/OtpInput';
import { useAuthForm } from '../hooks/useAuthForm';
import { useChallengeClock } from '../hooks/useChallengeClock';
import { emailSchema, resetSchema, verificationSchema } from '../schemas/authSchemas';
import { authService } from '../services/authService';
import { clearChallenge, readChallenge, saveChallenge } from '../services/challengeStorage';
import type { PendingChallenge } from '../types/auth';

export function VerifyOtpScreen() {
  const [challenge, setChallenge] = useState<PendingChallenge>();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const { busy, error, submit } = useAuthForm();
  const matchesChallenge = challenge?.email.toLowerCase() === email.trim().toLowerCase();
  const { expiresIn, resendIn } = useChallengeClock(matchesChallenge ? challenge?.sentAt ?? 0 : 0);
  const isReset = challenge?.kind === 'reset';

  useEffect(() => {
    let active = true;
    void readChallenge().then((value) => {
      if (!active) return;
      setChallenge(value);
      setEmail(value?.email ?? '');
      setReady(true);
    }, (failure: unknown) => {
      if (!active) return;
      setLoadError(authErrorMessage(failure));
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  async function resend() {
    const fields = emailSchema.parse({ email });
    if (isReset) await authService.forgot(fields.email);
    else await authService.resend(fields.email);
    const next: PendingChallenge = { kind: isReset ? 'reset' : 'verify', email: fields.email, sentAt: Date.now() };
    setChallenge(next);
    await saveChallenge(next);
  }

  async function verify() {
    if (isReset) await authService.reset(resetSchema.parse({ email, otp: code, password }));
    else await authService.verify(verificationSchema.parse({ email, otp: code }));
    await clearChallenge();
    router.replace({ pathname: '/login', params: { result: isReset ? 'reset' : 'verified' } });
  }

  return (
    <KeyboardAwareScreen>
      <AuthHeading title={isReset ? AUTH_COPY.reset : AUTH_COPY.verify}
        description={isReset ? AUTH_COPY.sent + ' Nhập mã 6 chữ số để đặt lại mật khẩu.' : 'Nhập mã 6 chữ số trong email của bạn.'} icon="mail-open-outline" />
      <AuthField attempted={!!error} schema={emailSchema.shape.email} invalid={invalidEmail} icon="mail-outline"
        label={AUTH_COPY.email} value={email} onChangeText={setEmail} editable={ready && !busy}
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} />
      <OtpInput value={code} onChange={setCode} editable={ready && !busy} />
      {isReset && <AuthField disabled={busy} attempted={!!error} schema={resetSchema.shape.password} invalid={passwordHint} helperText={passwordHint}
        icon="lock-closed-outline" label={AUTH_COPY.newPassword} value={password} onChangeText={setPassword}
        autoComplete="new-password" secureTextEntry maxLength={72} />}
      {!!challenge?.sentAt && matchesChallenge && <StatusBadge icon="time-outline" tone={expiresIn ? "info" : "warning"}
        label={expiresIn ? AUTH_COPY.expiresIn(expiresIn) : AUTH_COPY.codeExpired} />}
      {isReset && <AuthField disabled={busy} errorText={confirmation && confirmation !== password ? 'Mật khẩu xác nhận chưa khớp.' : undefined}
        label="Xác nhận mật khẩu mới" icon="lock-closed-outline" value={confirmation}
        onChangeText={setConfirmation} autoComplete="new-password" secureTextEntry maxLength={72} />}
      {(error || loadError) && <AuthAlert message={error || loadError} />}
      <BaseButton variant="primary" loading={busy} label={busy ? AUTH_COPY.submitting : isReset ? AUTH_COPY.reset : AUTH_COPY.verify}
        icon="checkmark" disabled={busy || !ready || code.length !== 6 || (isReset && (!confirmation || confirmation !== password))} onPress={() => void submit(verify)} />
      <BaseButton variant="outline" icon="refresh" label={resendIn ? AUTH_COPY.resendWait(resendIn) : AUTH_COPY.resend}
        disabled={busy || !ready || resendIn > 0} onPress={() => void submit(resend)} />
      <BaseButton variant="ghost" disabled={busy} label={AUTH_COPY.back} onPress={() => router.replace('/login')} />
    </KeyboardAwareScreen>
  );
}
