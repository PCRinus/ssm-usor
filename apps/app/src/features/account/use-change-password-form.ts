import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormReturn } from 'react-hook-form';

import { useAuth } from '@/features/auth/auth-context';
import { hasSecondFactor } from '@/features/auth/auth-store';
import {
  changePasswordSchema,
  type ChangePasswordValues,
  changePasswordWithCodeSchema,
} from '@/features/auth/password-schema';

export type ChangePasswordFormControls = UseFormReturn<ChangePasswordValues>;

export function useChangePasswordForm(): ChangePasswordFormControls {
  const { session } = useAuth();
  return useForm<ChangePasswordValues>({
    resolver: zodResolver(
      hasSecondFactor(session) ? changePasswordWithCodeSchema : changePasswordSchema
    ),
    defaultValues: { currentPassword: '', newPassword: '', code: '' },
  });
}
