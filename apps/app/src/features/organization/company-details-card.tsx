import { zodResolver } from '@hookform/resolvers/zod';
import { bankNameAfterIbanChange, formatIban } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Controller, useForm } from 'react-hook-form';

import {
  getGetBillingQueryKey,
  getGetOrganizationCompanyDetailsQueryKey,
  type OrganizationCompanyDetailsResponse,
  useGetOrganizationCompanyDetails,
  useUpdateOrganizationCompanyDetails,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { DatePicker } from '@/components/date-picker';
import { DocumentFieldsNote, Field, type FieldRequirement } from '@/components/form-field';
import { FormSection } from '@/components/form-section';
import { LoadFailed } from '@/components/load-failed';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { AnafLookupButton } from '@/features/clients/anaf-lookup-button';
import { CompanyLookupStatus } from '@/features/clients/company-lookup-status';
import { CountyCombobox } from '@/features/clients/county-combobox';
import { anafFill, useCompanyLookup } from '@/features/clients/use-company-lookup';
import { type OrganizationCompanyFocus, useFocusRequest } from '@/features/missing-data/focus';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';
import { todayIso } from '@/lib/dates';

import {
  companyDetailsFormSchema,
  type CompanyDetailsFormValues,
  toCompanyDetailsForm,
  toCompanyDetailsRequest,
} from './company-details-schema';

type CompanyDetails = OrganizationCompanyDetailsResponse['companyDetails'];

function fieldFor(focus: OrganizationCompanyFocus, saved: CompanyDetails) {
  const fields: Record<Exclude<OrganizationCompanyFocus, 'address'>, string> = {
    'legal-name': 'company-legalName',
    cui: 'company-cui',
    'trade-register': 'company-tradeRegisterNumber',
    'trade-register-date': 'company-tradeRegisterDate',
    'postal-code': 'company-postalCode',
    email: 'company-email',
    'representative-name': 'company-legalRepresentativeName',
    'representative-role': 'company-legalRepresentativeRole',
    phone: 'company-phone',
    'bank-account': saved.iban ? 'company-bankName' : 'company-iban',
  };
  if (focus !== 'address') return fields[focus];
  if (!saved.countyCode) return 'company-county';
  return saved.locality ? 'company-addressLine' : 'company-locality';
}

// Hiding the owner's form controls is a courtesy; the API and the database enforce the rule.
export function CompanyDetailsCard({
  canEdit,
  focus,
}: {
  canEdit: boolean;
  focus?: OrganizationCompanyFocus;
}) {
  const { request, key } = useApi();
  const details = useGetOrganizationCompanyDetails({
    request,
    query: { queryKey: key(getGetOrganizationCompanyDetailsQueryKey()) },
  });
  useFocusRequest(focus !== undefined, {
    ready: !details.isPending,
    field: focus && details.data ? fieldFor(focus, details.data.companyDetails) : undefined,
  });

  return (
    <div data-testid="company-details-card">
      {details.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : details.isError ? (
        <LoadFailed
          error={details.error}
          busy={details.isFetching}
          onRetry={() => void details.refetch()}
        >
          Nu am putut încărca datele firmei.
        </LoadFailed>
      ) : (
        // Keyed by what is saved, so the form starts again from what the server holds.
        <CompanyDetailsForm
          key={JSON.stringify(details.data.companyDetails)}
          saved={details.data.companyDetails}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

type TextField = Exclude<
  keyof CompanyDetailsFormValues,
  'countyCode' | 'vatPayer' | 'tradeRegisterDate'
>;

const shownInReplay = new Set<TextField>([
  'legalName',
  'tradeRegisterNumber',
  'locality',
  'addressLine',
  'postalCode',
  'legalRepresentativeRole',
  'iban',
  'bankName',
]);

function CompanyDetailsForm({ saved, canEdit }: { saved: CompanyDetails; canEdit: boolean }) {
  const { request, queryClient, key } = useApi();
  const savedToast = useSavedToast();
  const update = useUpdateOrganizationCompanyDetails({ request });
  const form = useForm<CompanyDetailsFormValues>({
    resolver: zodResolver(companyDetailsFormSchema),
    defaultValues: toCompanyDetailsForm(saved),
  });
  const formRef = useRevealErrors(form);
  const { errors, isDirty } = form.formState;
  function followIban(iban: string) {
    const bankName = bankNameAfterIbanChange(iban, form.getValues('bankName'));
    if (bankName !== form.getValues('bankName')) {
      form.setValue('bankName', bankName, { shouldDirty: true, shouldValidate: false });
    }
  }
  const { lookup, lookupCui } = useCompanyLookup(form, (company) => {
    // ANAF rarely holds them, so an empty answer keeps what the owner wrote.
    if (company.phone) form.setValue('phone', company.phone, anafFill);
    if (company.iban) {
      form.setValue('iban', formatIban(company.iban), anafFill);
      followIban(company.iban);
    }
  });
  const busy = update.isPending || lookup.status === 'loading';
  const locked = busy || !canEdit;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await update.mutateAsync({ data: toCompanyDetailsRequest(values) });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: key(getGetOrganizationCompanyDetailsQueryKey()),
        }),
        // Abonament shows the amounts without VAT by this box. Only marked stale: the billing
        // overview asks Stripe, so it is read when Abonament opens, not now.
        queryClient.invalidateQueries({ queryKey: getGetBillingQueryKey(), refetchType: 'none' }),
      ]);
      savedToast('Datele firmei au fost salvate.');
    } catch (cause) {
      form.setError('root.server', {
        message:
          commonFailure(cause) ??
          (cause instanceof ApiHttpError && cause.status === 403
            ? 'Doar adminii organizației pot modifica datele firmei.'
            : 'Nu am putut salva datele firmei. Verifică conexiunea și încearcă din nou.'),
      });
    }
  });

  const text = (
    name: TextField,
    label: string,
    mark: FieldRequirement | undefined,
    options: {
      hint?: string;
      className?: string;
      autoComplete?: string;
      type?: string;
      inputMode?: 'numeric';
      onChange?: (value: string) => void;
    } = {}
  ) => {
    const id = `company-${name}`;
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
          type={options.type}
          inputMode={options.inputMode}
          autoComplete={options.autoComplete ?? 'off'}
          disabled={locked}
          aria-invalid={Boolean(errors[name])}
          aria-describedby={errors[name] ? `${id}-error` : options.hint ? `${id}-hint` : undefined}
          {...(shownInReplay.has(name) && replayShow)}
          {...form.register(name, {
            onChange: options.onChange && ((event) => options.onChange?.(event.target.value)),
          })}
        />
      </Field>
    );
  };

  return (
    <form
      ref={formRef}
      data-testid="company-details-form"
      onSubmit={(event) => void onSubmit(event)}
      aria-busy={busy}
      noValidate
    >
      <div className="grid gap-8">
        {canEdit && <DocumentFieldsNote />}
        <FormSection
          block
          title="Identificare"
          description="Introdu CUI-ul ca să preiei datele de la ANAF. Le poți corecta înainte să le salvezi."
        >
          <Field
            id="company-cui"
            label="CUI"
            mark={canEdit ? { for: 'contract' } : undefined}
            error={errors.cui}
            className="sm:col-span-2"
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="company-cui"
                data-testid="company-cui"
                {...replayShow}
                inputMode="numeric"
                autoComplete="off"
                disabled={locked}
                aria-invalid={Boolean(errors.cui)}
                aria-describedby={errors.cui ? 'company-cui-error' : undefined}
                className="max-w-56"
                {...form.register('cui')}
              />
              {canEdit && (
                <AnafLookupButton
                  testId="company-lookup"
                  loading={lookup.status === 'loading'}
                  disabled={busy}
                  onClick={() => void lookupCui()}
                />
              )}
            </div>
          </Field>
          <CompanyLookupStatus lookup={lookup} testId="company-lookup-status" />
          {text(
            'legalName',
            'Denumire juridică',
            { for: 'setsAndContract' },
            {
              hint: 'Așa cum apare în actele firmei.',
              className: 'sm:col-span-2',
              autoComplete: 'organization',
            }
          )}
          {text('tradeRegisterNumber', 'Nr. registrul comerțului', { for: 'contract' })}
          <Field
            id="company-tradeRegisterDate"
            label="Data înregistrării"
            subgrid="sm"
            mark={canEdit ? 'optional' : undefined}
            error={errors.tradeRegisterDate}
          >
            <Controller
              control={form.control}
              name="tradeRegisterDate"
              render={({ field }) => (
                <DatePicker
                  id="company-tradeRegisterDate"
                  testId="company-tradeRegisterDate"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  max={todayIso()}
                  keepUnfinished
                  disabled={locked}
                  invalid={Boolean(errors.tradeRegisterDate)}
                  describedBy={
                    errors.tradeRegisterDate ? 'company-tradeRegisterDate-error' : undefined
                  }
                />
              )}
            />
          </Field>
          <div className="flex items-center gap-3 self-end pb-2">
            <Controller
              control={form.control}
              name="vatPayer"
              render={({ field }) => (
                <Checkbox
                  id="company-vatPayer"
                  data-testid="company-vatPayer"
                  checked={field.value}
                  disabled={locked}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  onBlur={field.onBlur}
                />
              )}
            />
            <Label htmlFor="company-vatPayer">Plătitor de TVA</Label>
          </div>
        </FormSection>

        <FormSection
          block
          title="Sediu și contact"
          description="Adresa din registrul comerțului și datele de contact ale firmei."
        >
          <Field
            id="company-county"
            label="Județ"
            subgrid="sm"
            mark={canEdit ? { for: 'contract' } : undefined}
            error={errors.countyCode}
          >
            <Controller
              control={form.control}
              name="countyCode"
              render={({ field }) => (
                <CountyCombobox
                  id="company-county"
                  testId="company-county"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={locked}
                  invalid={Boolean(errors.countyCode)}
                  describedBy={errors.countyCode ? 'company-county-error' : undefined}
                />
              )}
            />
          </Field>
          {text('locality', 'Localitate', { for: 'contract' })}
          {text('addressLine', 'Adresă', { for: 'contract' }, { className: 'sm:col-span-2' })}
          {text('postalCode', 'Cod poștal', 'optional', {
            inputMode: 'numeric',
            autoComplete: 'postal-code',
          })}
          {text('phone', 'Telefon', { for: 'contract' }, { type: 'tel', autoComplete: 'tel' })}
          {text('email', 'Email', 'optional', {
            type: 'email',
            autoComplete: 'email',
            hint: 'Apare în raportul semestrial pentru ITM.',
          })}
        </FormSection>

        <FormSection
          block
          title="Reprezentant legal"
          description={
            canEdit
              ? 'Numele și funcția sunt necesare pentru documentația SSM și contractul de prestări servicii.'
              : 'Cine semnează documentele în numele firmei.'
          }
        >
          {text('legalRepresentativeName', 'Nume și prenume', undefined, {
            autoComplete: 'name',
            hint: 'Așa cum apare în actele firmei.',
          })}
          {text('legalRepresentativeRole', 'Funcție', undefined, {
            hint: 'De exemplu „Administrator”.',
          })}
        </FormSection>

        <FormSection
          block
          title="Cont bancar"
          description={
            canEdit
              ? 'IBAN-ul și banca sunt necesare pentru contractul de prestări servicii.'
              : 'Apare în contractele cu clienții.'
          }
        >
          {text('iban', 'IBAN', undefined, {
            hint: 'Cu sau fără spații, de exemplu RO49 AAAA 1B31 0075 9384 0000.',
            onChange: followIban,
          })}
          {text('bankName', 'Banca', undefined, {
            hint: 'Se completează din IBAN pentru băncile din România. O poți corecta.',
          })}
        </FormSection>
        {(errors.root?.server || canEdit) && (
          <div className="grid gap-6">
            {errors.root?.server && (
              <Notice variant="destructive" data-testid="company-details-error">
                {errors.root.server.message}
              </Notice>
            )}
            {canEdit && (
              <div>
                <Button
                  type="submit"
                  data-testid="company-details-save"
                  disabled={busy || !isDirty}
                >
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
