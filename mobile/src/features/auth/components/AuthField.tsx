import { useState } from 'react';
import type { ZodType } from 'zod';
import { BaseInput, type BaseInputProps } from '@/src/components/base/BaseInput';

export function AuthField({ schema, invalid, attempted, ...props }: BaseInputProps & {
  schema?: ZodType; invalid?: string; attempted?: boolean;
}) {
  const [blurred, setBlurred] = useState(false);
  const showError = (attempted || blurred) && schema && !schema.safeParse(props.value).success;
  return <BaseInput {...props} density="regular" onBlur={event => {
    setBlurred(true);
    props.onBlur?.(event);
  }} errorText={props.errorText || (showError ? invalid : undefined)} />;
}

export const passwordHint = 'Từ 8 ký tự, tối đa 72 byte UTF-8. Mật khẩu không thể chỉ gồm khoảng trắng.';
export const invalidEmail = 'Nhập địa chỉ email hợp lệ.';
