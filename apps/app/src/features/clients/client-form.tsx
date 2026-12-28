import { Button } from '@ssm-usor/ui/components/button';
import { Card } from '@ssm-usor/ui/components/card';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { Controller } from 'react-hook-form';

import { keepOpener } from '@/app/opener';
import { useReturnOnClick } from '@/app/use-return-to-opener';
import { BackLink, TitleWithBack } from '@/components/back-link';
import { describedBy } from '@/components/described-by';
import { Field } from '@/components/form-field';
import { FormSection } from '@/components/form-section';
import { HelpLink } from '@/components/help-link';
import { Segmented } from '@/components/segmented';
import { useRevealErrors } from '@/components/use-reveal-errors';

import {
  ContactFields,
  IdentificationFields,
  RegisteredOfficeFields,
  RegistrationFields,
} from './client-fields';
import type { Client, ClientStage } from './client-form-schema';
import { useClientForm } from './use-client-form';

const wording = {
  client: { new: 'Client nou', save: 'Salvează și deschide clientul', testId: 'client' },
  lead: { new: 'Ofertă nouă', save: 'Salvează oferta', testId: 'lead' },
} as const;

// With a lead, the form corrects what was entered about it; without, it adds a client, or a
// lead when asked to.
export function ClientForm({ lead, newStage }: { lead?: Client; newStage?: ClientStage }) {
  const {
    form,
    onSubmit,
    onSubmitAndAddAnother,
    handleRepresentativeNameChange,
    markRepresentativeRoleTouched,
    lookup,
    lookupCui,
    stage,
    savingAction,
    isSaving,
  } = useClientForm(lead, newStage);
  const formRef = useRevealErrors(form);
  const cancel = useReturnOnClick(lead ? `/oferte/${lead.id}` : undefined);
  const words = wording[stage];
  const {
    register,
    control,
    formState: { errors },
  } = form;
  const busy = isSaving || lookup.status === 'loading';
  const input = (name: keyof typeof errors, hint?: boolean): Partial<ComponentProps<'input'>> => ({
    disabled: busy,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': describedBy(name, errors[name], hint),
  });

  // For a lead the contact is what there is to know first; for a client it comes last.
  const contactSection = (
    <FormSection
      title="Persoană de contact"
      description={
        stage === 'lead'
          ? 'Poate fi altcineva decât reprezentantul legal. La această adresă vei putea trimite contractul.'
          : undefined
      }
    >
      <ContactFields form={form} busy={busy} />
    </FormSection>
  );

  return (
    <div data-testid={lead ? 'edit-lead-page' : `new-${words.testId}-page`} className="space-y-7">
      <TitleWithBack
        back={
          lead ? (
            <BackLink to="/oferte/$leadId" params={{ leadId: lead.id }} label="Înapoi la ofertă" />
          ) : stage === 'lead' ? (
            <BackLink to="/oferte" label="Înapoi la oferte" />
          ) : (
            <BackLink to="/clienti" label="Înapoi la clienți" />
          )
        }
      >
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">
          {lead ? `Modifică: ${lead.legalName}` : words.new}
        </h1>
      </TitleWithBack>
      <form
        ref={formRef}
        className="grid gap-6"
        aria-busy={busy}
        aria-describedby={errors.root?.server ? 'client-form-error' : undefined}
        noValidate
        onSubmit={onSubmit}
      >
        <Card className="gap-0 divide-y py-0">
          <FormSection title="Identificare">
            <IdentificationFields
              form={form}
              busy={busy}
              lookup={lookup}
              onLookup={() => void lookupCui()}
            />
          </FormSection>

          {stage === 'lead' && contactSection}

          <FormSection title="Înregistrare">
            <RegistrationFields form={form} busy={busy} />
          </FormSection>

          <FormSection title="Sediu social">
            <RegisteredOfficeFields form={form} busy={busy} />
            {stage === 'client' && (
              <div className="grid gap-2 sm:col-span-2">
                <div className="flex flex-wrap items-center gap-1 text-sm leading-none font-medium">
                  <span>Se desfășoară activitate la sediul social?</span>
                  <span className="font-normal text-muted-foreground">(opțional)</span>
                  <HelpLink
                    topic="detalii.sediu-fara-activitate"
                    label="Ajutor: Se desfășoară activitate la sediul social?"
                  />
                </div>
                <Controller
                  control={control}
                  name="registeredOfficeHasActivity"
                  render={({ field }) => (
                    <Segmented
                      id="registeredOfficeHasActivity"
                      name="registeredOfficeHasActivity"
                      label="Se desfășoară activitate la sediul social?"
                      options={[
                        { value: 'yes', label: 'Da' },
                        { value: 'no', label: 'Nu' },
                      ]}
                      value={field.value === '' ? null : field.value}
                      disabled={busy}
                      testIdPrefix="client-office-activity"
                      onPick={field.onChange}
                    />
                  )}
                />
                <p className="text-xs text-muted-foreground">
                  Dacă alegi „Da”, sediul social se adaugă automat ca punct de lucru.
                </p>
              </div>
            )}
          </FormSection>

          {!lead && (
            <FormSection
              title="Reprezentant legal"
              description={
                stage === 'client'
                  ? 'Apare în documentele SSM și SU ale clientului.'
                  : 'Apare în contractul de prestări servicii.'
              }
            >
              <Field
                id="legalRepresentativeName"
                label="Nume și prenume"
                mark="optional"
                error={errors.legalRepresentativeName}
              >
                <Input
                  id="legalRepresentativeName"
                  data-testid="client-representative"
                  className="h-11"
                  {...register('legalRepresentativeName', {
                    onChange: (event) => handleRepresentativeNameChange(event.target.value),
                  })}
                  autoComplete="off"
                  {...input('legalRepresentativeName')}
                />
              </Field>
              <Field
                id="legalRepresentativeRole"
                label="Funcția"
                mark="optional"
                hint="De exemplu „Administrator”."
                error={errors.legalRepresentativeRole}
              >
                <Input
                  id="legalRepresentativeRole"
                  data-testid="client-representative-role"
                  className="h-11"
                  {...register('legalRepresentativeRole', {
                    onChange: markRepresentativeRoleTouched,
                  })}
                  autoComplete="off"
                  {...input('legalRepresentativeRole', true)}
                />
              </Field>
            </FormSection>
          )}

          {stage === 'lead' && (
            <FormSection title="Alte informații">
              <Field
                id="declaredEmployeeCount"
                label="Număr de lucrători"
                mark="optional"
                hint="Cât declară firma. Ca client, numărul vine din lista de lucrători."
                error={errors.declaredEmployeeCount}
              >
                <Input
                  id="declaredEmployeeCount"
                  data-testid="client-employees"
                  className="h-11"
                  {...register('declaredEmployeeCount')}
                  inputMode="numeric"
                  {...input('declaredEmployeeCount', true)}
                />
              </Field>
            </FormSection>
          )}

          {stage === 'client' && contactSection}
        </Card>

        {errors.root?.server && (
          <Notice variant="destructive" id="client-form-error" data-testid="client-form-error">
            {errors.root.server.message}
          </Notice>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="h-11" data-testid="client-submit" disabled={busy}>
            {isSaving && savingAction !== 'another'
              ? 'Se salvează…'
              : lead
                ? 'Salvează modificările'
                : words.save}
          </Button>
          {!lead && stage === 'client' && (
            <Button
              type="button"
              variant="bordered"
              className="h-11"
              data-testid="client-submit-another"
              disabled={busy}
              onClick={onSubmitAndAddAnother}
            >
              {savingAction === 'another' ? 'Se salvează…' : 'Salvează și adaugă alt client'}
            </Button>
          )}
          <Button asChild type="button" variant="ghost" className="h-11">
            {lead ? (
              <Link
                to="/oferte/$leadId"
                params={{ leadId: lead.id }}
                state={keepOpener}
                onClick={cancel}
              >
                Renunță
              </Link>
            ) : (
              <Link to={stage === 'lead' ? '/oferte' : '/clienti'} onClick={cancel}>
                Renunță
              </Link>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
