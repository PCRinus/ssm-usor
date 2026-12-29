import { zodResolver } from '@hookform/resolvers/zod';
import {
  type KnowledgeTest,
  knowledgeTestCodeOf,
  knowledgeTestLabels,
  knowledgeTestSchema,
  testResultMaterial,
  type TrainingDomain,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { toast } from '@ssm-usor/ui/lib/toast';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import {
  type EmployeeTestsResponse,
  useGetTrainingProposal,
  useRecordPaperTestResult,
  useUpdateTestResult,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { DatePicker } from '@/components/date-picker';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { HelpLink } from '@/components/help-link';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { invalidateSignatures } from '@/features/signatures/signature-queries';
import { notOnSheet } from '@/features/trainings/training-format';
import { trainingProposalKey } from '@/features/trainings/training-queries';
import { todayIso } from '@/lib/dates';

import { invalidateEmployeeTests, testFailure } from './test-format';

export type TestResult = EmployeeTestsResponse['ssm']['results'][number];

export type TestResultTarget =
  | { kind: 'paper'; tests: readonly KnowledgeTest[] }
  | { kind: 'examiner'; result: TestResult }
  | null;

const missingName = 'Scrie numele examinatorului.';
const missingJobTitle = 'Scrie funcția examinatorului.';

// A result recorded from paper may name no examiner, as its sheet may not (ADR 042); one named
// has a name and a function. Naming the examiner of a result asks for both.
const resultFormSchema = (examinerRequired: boolean) =>
  z
    .object({
      test: knowledgeTestSchema,
      takenOn: z
        .string()
        .min(1, 'Alege ziua în care a susținut testul.')
        .refine((value) => value <= todayIso(), 'Ziua testului nu poate fi în viitor.'),
      examinerName: z.string().trim().max(160, 'Numele are cel mult 160 de caractere.'),
      examinerJobTitle: z.string().trim().max(160, 'Funcția are cel mult 160 de caractere.'),
    })
    .superRefine((values, ctx) => {
      const name = values.examinerName !== '';
      const jobTitle = values.examinerJobTitle !== '';
      if (!examinerRequired && name === jobTitle) return;
      if (!name) ctx.addIssue({ code: 'custom', path: ['examinerName'], message: missingName });
      if (!jobTitle) {
        ctx.addIssue({ code: 'custom', path: ['examinerJobTitle'], message: missingJobTitle });
      }
    });

type ResultFormValues = z.infer<ReturnType<typeof resultFormSchema>>;

interface Examiner {
  name: string;
  jobTitle: string | null;
}

export function TestResultDialog({
  clientId,
  employeeId,
  domain,
  target,
  onClose,
}: {
  clientId: string;
  employeeId: string;
  domain: TrainingDomain;
  target: TestResultTarget;
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={target !== null} onClose={onClose}>
      {target && (
        <ProposedExaminer
          key={target.kind === 'examiner' ? target.result.id : 'paper'}
          clientId={clientId}
          domain={domain}
          skip={target.kind === 'examiner' && target.result.examiner !== null}
        >
          {(proposed) => (
            <ResultForm
              clientId={clientId}
              employeeId={employeeId}
              domain={domain}
              target={target}
              proposed={proposed}
              onClose={onClose}
            />
          )}
        </ProposedExaminer>
      )}
    </ResponsiveFormDialog>
  );
}

// The examiner is who gives the introductory general training (ADR 024): the proposal names the
// specialist for occupational safety and the fire-safety technician for fire safety.
function ProposedExaminer({
  clientId,
  domain,
  skip,
  children,
}: {
  clientId: string;
  domain: TrainingDomain;
  skip: boolean;
  children: (proposed: Examiner | null) => ReactNode;
}) {
  const { request, key } = useApi();
  const body = { domain, phase: 'introductory_general', heldOn: todayIso() } as const;
  const proposal = useGetTrainingProposal(clientId, body, {
    request,
    query: {
      queryKey: key(trainingProposalKey(clientId, body)),
      enabled: !skip && Boolean(request.baseUrl),
      retry: false,
    },
  });
  if (!skip && proposal.isLoading) {
    return (
      <FormDialogContent
        className="sm:max-w-lg"
        title="Se pregătește formularul…"
        description={<span className="sr-only">Se încarcă examinatorul propus.</span>}
        dirty={false}
      >
        <Skeleton aria-busy="true" className="h-40 w-full" />
      </FormDialogContent>
    );
  }
  return children(skip ? null : (proposal.data?.trainer ?? null));
}

function ResultForm({
  clientId,
  employeeId,
  domain,
  target,
  proposed,
  onClose,
}: {
  clientId: string;
  employeeId: string;
  domain: TrainingDomain;
  target: NonNullable<TestResultTarget>;
  proposed: Examiner | null;
  onClose: () => void;
}) {
  const { request, queryClient } = useApi();
  const record = useRecordPaperTestResult({ request });
  const update = useUpdateTestResult({ request });
  const result = target.kind === 'examiner' ? target.result : null;
  const examiner = result?.examiner ?? proposed;
  const fromPaper = target.kind === 'paper';
  const form = useForm<ResultFormValues>({
    resolver: zodResolver(resultFormSchema(!fromPaper)),
    defaultValues: {
      test: result?.test ?? (target.kind === 'paper' ? target.tests[0] : 'hiring'),
      takenOn: result?.takenOn ?? todayIso(),
      examinerName: examiner?.name ?? '',
      examinerJobTitle: examiner?.jobTitle ?? '',
    },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting: busy } = form.formState;
  const [test, examinerName, examinerJobTitle] = useWatch({
    control: form.control,
    name: ['test', 'examinerName', 'examinerJobTitle'],
  });
  const examinerRequired = !fromPaper || Boolean(examinerName.trim() || examinerJobTitle.trim());
  const tests = target.kind === 'paper' ? target.tests : [];

  const onSubmit = form.handleSubmit(async (values) => {
    const examinerValue = { name: values.examinerName, jobTitle: values.examinerJobTitle };
    const named = values.examinerName !== '';
    try {
      if (result) {
        await update.mutateAsync({
          clientId,
          employeeId,
          resultId: result.id,
          data: { examiner: examinerValue },
        });
      } else {
        await record.mutateAsync({
          clientId,
          employeeId,
          data: {
            domain,
            test: values.test,
            takenOn: values.takenOn,
            grade: 'admis',
            examiner: named ? examinerValue : null,
          },
        });
      }
      await Promise.all([
        invalidateEmployeeTests(queryClient, clientId, employeeId),
        // A new examiner voids the pending request on the test sheet and is asked in its place.
        ...(result ? [invalidateSignatures(queryClient, clientId)] : []),
      ]);
      toast.success(result ? 'Examinatorul a fost salvat.' : 'Rezultatul a fost înregistrat.');
      onClose();
    } catch (cause) {
      form.setError('root.server', {
        message: testFailure(
          cause,
          'Nu am putut salva rezultatul. Verifică conexiunea și încearcă din nou.',
          'Lucrătorul sau rezultatul nu mai există. Reîncarcă pagina.'
        ),
      });
    }
  });

  return (
    <FormDialogContent
      data-testid="test-result-dialog"
      className="sm:max-w-lg"
      title={result ? 'Modifică examinatorul' : 'Înregistrează un rezultat de pe hârtie'}
      description={
        result ? (
          'Examinatorul apare în fișa individuală, în rândul rezultatului.'
        ) : (
          <>
            Pentru un test completat pe exemplarul tipărit și promovat. Un test nepromovat nu se
            înregistrează: contează susținerea următoare.{' '}
            <HelpLink topic="angajati.rezultat-de-pe-hartie">Află mai mult</HelpLink>
          </>
        )
      }
      form={{ ref: formRef, onSubmit: (event) => void onSubmit(event) }}
      saving={busy}
      dirty={form.formState.isDirty}
      error={
        errors.root?.server && (
          <Notice variant="destructive" data-testid="test-result-error">
            {errors.root.server.message}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button type="submit" data-testid="test-result-submit" disabled={busy}>
            {busy ? 'Se salvează…' : result ? 'Salvează' : 'Înregistrează rezultatul'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        {!result && (
          <>
            <Field
              id="test-result-test"
              label="Testul"
              mark={tests.length > 1 ? 'required' : undefined}
            >
              {tests.length > 1 ? (
                <NativeSelect
                  id="test-result-test"
                  data-testid="test-result-test"
                  required
                  disabled={busy}
                  {...form.register('test')}
                >
                  {tests.map((each) => (
                    <NativeSelectOption key={each} value={each}>
                      {knowledgeTestLabels[each]} ({knowledgeTestCodeOf(domain, each)})
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ) : (
                <Input
                  id="test-result-test"
                  data-testid="test-result-test"
                  readOnly
                  value={`${knowledgeTestLabels[test]} (${knowledgeTestCodeOf(domain, test)})`}
                />
              )}
            </Field>
            <p className="-mt-2 text-xs text-muted-foreground">
              Materialul examinat: {testResultMaterial(domain, test)}. Calificativ: admis.
            </p>
            <Field
              id="test-result-taken-on"
              label="Ziua testului"
              mark="required"
              error={errors.takenOn}
            >
              <Controller
                control={form.control}
                name="takenOn"
                render={({ field }) => (
                  <DatePicker
                    id="test-result-taken-on"
                    testId="test-result-taken-on"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    max={todayIso()}
                    disabled={busy}
                    invalid={Boolean(errors.takenOn)}
                    describedBy={errors.takenOn ? 'test-result-taken-on-error' : undefined}
                    required
                  />
                )}
              />
            </Field>
          </>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="test-result-examiner-name"
            label="Examinatorul"
            mark={examinerRequired ? 'required' : 'optional'}
            error={errors.examinerName}
          >
            <Input
              id="test-result-examiner-name"
              data-testid="test-result-examiner-name"
              autoComplete="off"
              placeholder={fromPaper ? notOnSheet.name : undefined}
              disabled={busy}
              required={examinerRequired}
              aria-invalid={Boolean(errors.examinerName)}
              aria-describedby={errors.examinerName ? 'test-result-examiner-name-error' : undefined}
              {...form.register('examinerName')}
            />
          </Field>
          <Field
            id="test-result-examiner-job-title"
            label="Funcția"
            mark={examinerRequired ? 'required' : 'optional'}
            error={errors.examinerJobTitle}
          >
            <Input
              id="test-result-examiner-job-title"
              data-testid="test-result-examiner-job-title"
              autoComplete="off"
              disabled={busy}
              required={examinerRequired}
              aria-invalid={Boolean(errors.examinerJobTitle)}
              aria-describedby={
                errors.examinerJobTitle ? 'test-result-examiner-job-title-error' : undefined
              }
              {...form.register('examinerJobTitle')}
            />
          </Field>
        </div>
      </div>
    </FormDialogContent>
  );
}
