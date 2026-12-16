import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormReturn } from 'react-hook-form';

import type { MeResponse } from '@/api/generated/api';

import { profileFormSchema, type ProfileFormValues } from './profile-schema';

export type ProfileFormControls = UseFormReturn<ProfileFormValues>;

export function useProfileForm(me: MeResponse | undefined): ProfileFormControls {
  return useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { fullName: '', professionalTitle: '' },
    values: me && {
      fullName: me.profile?.fullName ?? '',
      professionalTitle: me.profile?.professionalTitle ?? '',
    },
  });
}
