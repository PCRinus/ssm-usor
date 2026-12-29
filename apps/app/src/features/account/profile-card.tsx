import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';

import { getGetMeQueryKey, useUpdateProfile } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { DocumentFieldsNote, Field } from '@/components/form-field';
import { SectionCard } from '@/components/section-card';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';

import type { ProfileFormControls } from './use-profile-form';

export function ProfileCard({ form, email }: { form: ProfileFormControls; email: string }) {
  const { request, queryClient } = useApi();
  const savedToast = useSavedToast();
  const update = useUpdateProfile({ request });
  const formRef = useRevealErrors(form);
  const { errors, isDirty, isSubmitting: busy } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await update.mutateAsync({
        data: { fullName: values.fullName, professionalTitle: values.professionalTitle || null },
      });
      await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
      form.reset(values);
      // The page under the settings stays open and may print the name or miss the title.
      void queryClient.invalidateQueries();
      savedToast('Profilul a fost salvat.');
    } catch (cause) {
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          'Nu am putut salva profilul. Verifică conexiunea și încearcă din nou.',
      });
    }
  });

  return (
    <SectionCard title="Date personale" data-testid="profile-card">
      <form
        ref={formRef}
        onSubmit={(event) => void onSubmit(event)}
        aria-busy={busy}
        noValidate
        className="grid gap-5"
      >
        <DocumentFieldsNote required />
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-6">
          <Field
            subgrid="sm"
            id="profile-full-name"
            label="Nume și prenume"
            mark="required"
            error={errors.fullName}
          >
            <Input
              id="profile-full-name"
              required
              data-testid="profile-full-name"
              autoComplete="name"
              disabled={busy}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'profile-full-name-error' : undefined}
              {...form.register('fullName')}
            />
          </Field>
          <Field
            subgrid="sm"
            id="profile-professional-title"
            label="Titlu profesional"
            mark={{ for: 'ssm' }}
            hint="Apare lângă numele tău în documente, de exemplu „Evaluator autorizat”."
            error={errors.professionalTitle}
          >
            <Input
              id="profile-professional-title"
              data-testid="profile-professional-title"
              {...replayShow}
              autoComplete="organization-title"
              disabled={busy}
              aria-invalid={Boolean(errors.professionalTitle)}
              aria-describedby={
                errors.professionalTitle
                  ? 'profile-professional-title-error'
                  : 'profile-professional-title-hint'
              }
              {...form.register('professionalTitle')}
            />
          </Field>
          <Field
            id="profile-email"
            label="Adresa de email"
            hint="Cu această adresă te autentifici. Deocamdată nu poate fi schimbată din aplicație."
          >
            <Input
              id="profile-email"
              data-testid="profile-email"
              value={email}
              readOnly
              aria-describedby="profile-email-hint"
              className="bg-muted"
            />
          </Field>
        </div>
        {errors.root?.server && (
          <Notice variant="destructive" data-testid="profile-error">
            {errors.root.server.message}
          </Notice>
        )}
        <div>
          <Button
            type="submit"
            data-testid="profile-save"
            disabled={busy || !isDirty}
            className="max-sm:w-full"
          >
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
