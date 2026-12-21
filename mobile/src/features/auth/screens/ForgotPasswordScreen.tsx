import { router } from 'expo-router';
import { useState } from 'react';
import { BaseButton } from '@/src/components/base/BaseButton';
import { AuthField, invalidEmail } from '../components/AuthField';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { AuthAlert, AuthHeading } from '../components/AuthHeading';
import { useAuthForm } from '../hooks/useAuthForm';
import { emailSchema } from '../schemas/authSchemas';
import { authService } from '../services/authService';
import { saveChallenge } from '../services/challengeStorage';

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const { busy, error, submit } = useAuthForm();

  async function requestCode() {
    const fields = emailSchema.parse({ email });
    await authService.forgot(fields.email);
    await saveChallenge({ kind: 'reset', email: fields.email, sentAt: Date.now() });
    router.replace('/verify-otp');
  }

  return (
    <KeyboardAwareScreen>
      <AuthHeading title="Quên mật khẩu?" icon="lock-closed-outline"
        description="Nhập email của bạn. Nếu đủ điều kiện, bạn sẽ nhận được mã xác thực gồm 6 chữ số." />
      <AuthField disabled={busy} attempted={!!error} schema={emailSchema.shape.email} invalid={invalidEmail}
        label="Email đã đăng ký" icon="mail-outline" value={email} onChangeText={setEmail} autoComplete="email"
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} />
      {!!error && <AuthAlert message={error} />}
      <BaseButton loading={busy} variant="primary" label={busy ? AUTH_COPY.submitting : 'Gửi mã xác thực'} icon="arrow-forward" disabled={busy}
        onPress={() => void submit(requestCode)} />
      <BaseButton variant="ghost" disabled={busy} label={AUTH_COPY.back} onPress={() => router.replace('/login')} />
    </KeyboardAwareScreen>
  );
}
