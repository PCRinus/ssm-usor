import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useForm } from 'react-hook-form';

import { replayShow } from '@/app/observability/replay-masking';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { useRevealErrors } from '@/components/use-reveal-errors';

import type { ProfileNaming } from './profile-naming';
import {
  isProfileNameTaken,
  profileFailure,
  profileNameFormSchema,
  type ProfileNameFormValues,
  profileNameTaken,
} from './profile-schema';

export function ProfileNameDialog({
  naming,
  onClose,
}: {
  naming: ProfileNaming | null;
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={naming !== null} onClose={onClose}>
      {naming && <ProfileNameForm naming={naming} onClose={onClose} />}
    </ResponsiveFormDialog>
  );
}

function ProfileNameForm({ naming, onClose }: { naming: ProfileNaming; onClose: () => void }) {
  const form = useForm<ProfileNameFormValues>({
    resolver: zodResolver(profileNameFormSchema),
    defaultValues: { name: naming.defaultName },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;

  const onSubmit = form.handleSubmit(async ({ name }) => {
    try {
      await naming.submit(name);
      onClose();
    } catch (cause) {
      if (isProfileNameTaken(cause)) {
        form.setError('name', { message: profileNameTaken });
        return;
      }
      form.setError('root.server', { message: profileFailure(cause, naming.failure) });
    }
  });

  return (
    <FormDialogContent
      data-testid="profile-name-dialog"
      className="sm:max-w-lg"
      title={naming.title}
      description={naming.description}
      form={{ ...replayShow, ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      saving={busy}
      dirty={form.formState.isDirty}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="profile-name-error-notice">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button type="submit" data-testid="profile-name-submit" disabled={busy}>
            {busy ? naming.pendingLabel : naming.submitLabel}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Field id="profile-name" label="Denumirea evaluării" mark="required" error={errors.name}>
          <Input
            required
            id="profile-name"
            data-testid="profile-name"
            autoComplete="off"
            placeholder="Lucrător de birou, Șofer, Lucrător în atelier…"
            disabled={busy}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'profile-name-error' : undefined}
            {...form.register('name')}
          />
        </Field>
      </div>
    </FormDialogContent>
  );
}
