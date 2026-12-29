import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  getGetOrganizationAuthorizationsQueryKey,
  getListOrganizationMembersQueryKey,
  type OrganizationAuthorizationsResponse,
  type OrganizationMemberListResponse,
  useGetOrganizationAuthorizations,
  useListOrganizationMembers,
  useUpdateOrganizationAuthorizations,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayMask, replayShow } from '@/app/observability/replay-masking';
import { DatePicker } from '@/components/date-picker';
import { DocumentFieldsNote, Field, type FieldRequirement } from '@/components/form-field';
import { FormSection } from '@/components/form-section';
import { LoadFailed } from '@/components/load-failed';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { type AuthorizationsFocus, useFocusRequest } from '@/features/missing-data/focus';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

import {
  authorizationsFormSchema,
  type AuthorizationsFormValues,
  toAuthorizationsForm,
  toAuthorizationsRequest,
} from './authorizations-schema';
import { memberName } from './team-list';

type Authorizations = OrganizationAuthorizationsResponse['authorizations'];
type Member = OrganizationMemberListResponse['items'][number];

function fieldFor(focus: AuthorizationsFocus, saved: Authorizations) {
  if (focus === 'risk-evaluator') {
    return saved.riskEvaluatorName
      ? 'authorizations-riskEvaluatorTitle'
      : 'authorizations-riskEvaluatorName';
  }
  if (focus === 'fire-safety-technician') {
    return saved.fireSafetyTechnicianName
      ? 'authorizations-fireSafetyTechnicianCertificate'
      : 'authorizations-fireSafetyTechnicianName';
  }
  if (focus === 'head-of-service') return 'authorizations-headOfServiceName';
  if (!saved.authorizationCertificateNumber) return 'authorizations-authorizationCertificateNumber';
  if (!saved.authorizationCertificateDate) return 'authorizations-authorizationCertificateDate';
  return 'authorizations-authorizationCertificateIssuer';
}

// Hiding the owner's form controls is a courtesy; the API and the database enforce the rule.
export function AuthorizationsCard({
  canEdit,
  focus,
}: {
  canEdit: boolean;
  focus?: AuthorizationsFocus;
}) {
  const { request, key } = useApi();
  const saved = useGetOrganizationAuthorizations({
    request,
    query: { queryKey: key(getGetOrganizationAuthorizationsQueryKey()) },
  });
  const members = useListOrganizationMembers({
    request,
    query: { queryKey: key(getListOrganizationMembersQueryKey()) },
  });
  useFocusRequest(focus !== undefined, {
    ready: !saved.isPending && !members.isPending,
    field: focus && saved.data ? fieldFor(focus, saved.data.authorizations) : undefined,
  });

  return (
    <div data-testid="authorizations-card">
      {saved.isPending || members.isPending ? (
        <Skeleton className="h-72 w-full" />
      ) : saved.isError ? (
        <LoadFailed
          error={saved.error}
          busy={saved.isFetching}
          onRetry={() => void saved.refetch()}
        >
          Nu am putut încărca abilitările.
        </LoadFailed>
      ) : (
        // Keyed by what is saved, so the form starts again from what the server holds.
        <AuthorizationsForm
          key={JSON.stringify(saved.data.authorizations)}
          saved={saved.data.authorizations}
          members={members.data?.items ?? []}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

type TextField = Exclude<
  keyof AuthorizationsFormValues,
  'authorizationCertificateDate' | 'headOfServiceUserId'
>;

const shownInReplay = new Set<TextField>([
  'authorizationCertificateNumber',
  'authorizationCertificateIssuer',
  'fireSafetyAuthorization',
  'riskEvaluatorTitle',
]);

function AuthorizationsForm({
  saved,
  members,
  canEdit,
}: {
  saved: Authorizations;
  members: readonly Member[];
  canEdit: boolean;
}) {
  const { request, queryClient, key } = useApi();
  const savedToast = useSavedToast();
  const update = useUpdateOrganizationAuthorizations({ request });
  const form = useForm<AuthorizationsFormValues>({
    resolver: zodResolver(authorizationsFormSchema),
    defaultValues: toAuthorizationsForm(saved),
  });
  const formRef = useRevealErrors(form);
  const { errors, isDirty } = form.formState;
  const busy = update.isPending;
  const locked = busy || !canEdit;
  const sortedMembers = [...members].sort((a, b) =>
    memberName(a).localeCompare(memberName(b), 'ro', { sensitivity: 'base' })
  );

  const [linkedUserId, setLinkedUserId] = useState(saved.headOfServiceUserId ?? '');

  const [evaluatorName, evaluatorTitle] = useWatch({
    control: form.control,
    name: ['riskEvaluatorName', 'riskEvaluatorTitle'],
  });
  const evaluatorMark = evaluatorName.trim() || evaluatorTitle.trim() ? 'required' : 'optional';

  function followMember(userId: string) {
    const previous = members.find((each) => each.userId === linkedUserId);
    setLinkedUserId(userId);
    const member = members.find((each) => each.userId === userId);
    const name = form.getValues('headOfServiceName').trim();
    if (member?.fullName && (!name || name === previous?.fullName?.trim())) {
      form.setValue('headOfServiceName', member.fullName, { shouldDirty: true });
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await update.mutateAsync({ data: toAuthorizationsRequest(values) });
      await queryClient.invalidateQueries({
        queryKey: key(getGetOrganizationAuthorizationsQueryKey()),
      });
      savedToast('Abilitările au fost salvate.');
    } catch (cause) {
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (cause instanceof ApiHttpError && cause.status === 403
            ? 'Doar adminii organizației pot modifica abilitările.'
            : 'Nu am putut salva abilitările. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  const text = (
    name: TextField,
    label: string,
    mark: FieldRequirement | undefined,
    options: { hint?: string; className?: string } = {}
  ) => {
    const id = `authorizations-${name}`;
    return (
      <Field
        id={id}
        label={label}
        subgrid="sm"
        mark={canEdit ? mark : undefined}
        hint={options.hint}
        error={errors[name]}
        className={options.className}
      >
        <Input
          id={id}
          data-testid={id}
          autoComplete="off"
          disabled={locked}
          required={canEdit && mark === 'required'}
          aria-invalid={Boolean(errors[name])}
          aria-describedby={errors[name] ? `${id}-error` : options.hint ? `${id}-hint` : undefined}
          {...(shownInReplay.has(name) && replayShow)}
          {...form.register(name)}
        />
      </Field>
    );
  };

  return (
    <form
      ref={formRef}
      data-testid="authorizations-form"
      onSubmit={(event) => void onSubmit(event)}
      aria-busy={busy}
      noValidate
    >
      <div className="grid gap-8">
        {canEdit && (
          <DocumentFieldsNote required={evaluatorMark === 'required' || Boolean(linkedUserId)} />
        )}
        <FormSection
          block
          title="Certificat de abilitare SSM"
          description={
            canEdit
              ? 'Poți salva fără aceste date. Completează toate cele trei câmpuri înainte de a genera contractul de prestări servicii.'
              : undefined
          }
        >
          {text('authorizationCertificateNumber', 'Număr', undefined)}
          <Field
            id="authorizations-authorizationCertificateDate"
            label="Data emiterii"
            subgrid="sm"
            error={errors.authorizationCertificateDate}
          >
            <Controller
              control={form.control}
              name="authorizationCertificateDate"
              render={({ field }) => (
                <DatePicker
                  id="authorizations-authorizationCertificateDate"
                  testId="authorizations-authorizationCertificateDate"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  max={todayIso()}
                  keepUnfinished
                  disabled={locked}
                  invalid={Boolean(errors.authorizationCertificateDate)}
                  describedBy={
                    errors.authorizationCertificateDate
                      ? 'authorizations-authorizationCertificateDate-error'
                      : undefined
                  }
                />
              )}
            />
          </Field>
          {text('authorizationCertificateIssuer', 'Emis de', undefined, {
            hint: 'Scrie-l ca pe certificat, de exemplu „Comisia de abilitare și avizare, ITM Timiș”.',
            className: 'sm:col-span-2',
          })}
        </FormSection>

        <FormSection
          block
          title="Cadru tehnic PSI"
          help="organizatie.cadru-tehnic-psi"
          description={
            canEdit
              ? undefined
              : 'Fără nume și certificat, contractul de prestări servicii și documentația SU nu se generează.'
          }
        >
          {text('fireSafetyTechnicianName', 'Nume și prenume', { for: 'suContract' })}
          {text(
            'fireSafetyTechnicianCertificate',
            'Certificat',
            { for: 'suContract' },
            {
              hint: 'Seria și numărul certificatului de cadru tehnic.',
            }
          )}
          {text('fireSafetyAuthorization', 'Autorizație ISU', 'optional', {
            hint: 'Autorizația inspectoratului după Legea 307/2006 art. 12², de exemplu „nr. 12 din 15.09.2026, ISU Cluj”. Dacă o completezi, apare în decizia privind cadrul tehnic PSI.',
            className: 'sm:col-span-2',
          })}
        </FormSection>

        <FormSection
          block
          title="Evaluator de riscuri"
          description="Coordonatorul evaluării riscurilor, numit în decizia privind echipa de evaluare și în evaluarea riscurilor."
        >
          {!saved.riskEvaluatorName && (
            <Notice
              variant="info"
              className="sm:col-span-2"
              data-testid="authorizations-risk-evaluator-hint"
            >
              Fără un evaluator, documentele îl numesc coordonator pe cel care le generează, cu
              titlul profesional din profilul lui.
            </Notice>
          )}
          {text('riskEvaluatorName', 'Nume și prenume', evaluatorMark, {
            hint: 'De exemplu „Ing. Maria IONESCU”.',
          })}
          {text('riskEvaluatorTitle', 'Calitate', evaluatorMark, {
            hint: 'Apare după nume, de exemplu „evaluator de riscuri atestat”.',
          })}
          {text('riskEvaluatorCertificate', 'Certificat', 'optional', {
            hint: 'Seria și numărul certificatului de evaluator. Dacă îl completezi, apare după calitate.',
            className: 'sm:col-span-2',
          })}
        </FormSection>
        <FormSection
          block
          title="Conducătorul serviciului extern"
          description="Semnează raportul semestrial pentru ITM, alături de reprezentantul legal."
        >
          {text('headOfServiceName', 'Nume și prenume', linkedUserId ? 'required' : 'optional')}
          <Field
            id="authorizations-headOfServiceUserId"
            label="Membru al echipei"
            subgrid="sm"
            mark={canEdit ? 'optional' : undefined}
            hint="Alegerea completează numele. Pe raport, la semnătură, apare numele scris aici."
            error={errors.headOfServiceUserId}
          >
            <NativeSelect
              id="authorizations-headOfServiceUserId"
              data-testid="authorizations-headOfServiceUserId"
              disabled={locked}
              aria-invalid={Boolean(errors.headOfServiceUserId)}
              aria-describedby={
                errors.headOfServiceUserId
                  ? 'authorizations-headOfServiceUserId-error'
                  : 'authorizations-headOfServiceUserId-hint'
              }
              {...form.register('headOfServiceUserId', {
                onChange: (event) => followMember(event.target.value),
              })}
            >
              <NativeSelectOption value="">Nu folosește aplicația</NativeSelectOption>
              {saved.headOfServiceUserId &&
                !members.some((member) => member.userId === saved.headOfServiceUserId) && (
                  <NativeSelectOption value={saved.headOfServiceUserId} {...replayMask}>
                    {saved.headOfServiceName ?? 'Membrul ales'}
                  </NativeSelectOption>
                )}
              {sortedMembers.map((member) => (
                <NativeSelectOption key={member.userId} value={member.userId} {...replayMask}>
                  {memberName(member)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </FormSection>
        {(errors.root?.server || canEdit) && (
          <div className="grid gap-6">
            {errors.root?.server && (
              <Notice variant="destructive" data-testid="authorizations-error">
                {errors.root.server.message}
              </Notice>
            )}
            {canEdit && (
              <div>
                <Button type="submit" data-testid="authorizations-save" disabled={busy || !isDirty}>
                  {update.isPending ? 'Se salvează…' : 'Salvează'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
