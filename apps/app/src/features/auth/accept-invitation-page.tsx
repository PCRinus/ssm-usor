import { zodResolver } from '@hookform/resolvers/zod';
import { currentTermsVersion } from '@ssm-usor/contracts';
import { useCaptcha } from '@ssm-usor/spa-runtime/captcha';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';

import {
  getGetMeQueryKey,
  type InvitationLookupResponse,
  lookupInvitation,
  useAcceptInvitation,
  useJoinWithInvitation,
} from '@/api/generated/api';
import { apiErrorBody, apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { Field } from '@/components/form-field';
import { maskPeople } from '@/components/mask-people';
import { PasswordInput } from '@/components/password-input';
import { useRevealErrors } from '@/components/use-reveal-errors';
import { useMe } from '@/features/account/use-me';
import { roleLabels } from '@/features/organization/labels';
import { formatDay } from '@/lib/dates';

import {
  createAccountSchema,
  type CreateAccountValues,
  joinSchema,
  type JoinValues,
} from './accept-schema';
import { useAuth } from './auth-context';
import { newPasswordHint } from './password-schema';

const invitationRoute = getRouteApi('/invitatie');

const closedMessages: Record<string, { title: string; text: string }> = {
  accepted: {
    title: 'Invitația a fost deja acceptată',
    text: 'Contul tău există. Autentifică-te ca să intri în organizație.',
  },
  revoked: {
    title: 'Invitația a fost revocată',
    text: 'Cere adminului organizației să îți trimită una nouă.',
  },
  expired: {
    title: 'Invitația a expirat',
    text: 'Linkul a fost valabil 7 zile. Cere adminului organizației să îți trimită o invitație nouă.',
  },
};

function acceptMessage(cause: unknown) {
  switch (apiErrorReason(cause)) {
    case 'invitation_accepted':
      return 'Invitația a fost deja acceptată. Autentifică-te ca să intri în organizație.';
    case 'invitation_revoked':
      return 'Invitația a fost revocată între timp. Cere una nouă adminului.';
    case 'invitation_expired':
      return 'Invitația a expirat între timp. Cere una nouă adminului.';
    case 'account_exists':
      return 'Există deja un cont cu această adresă. Reîncarcă pagina și autentifică-te ca să accepți.';
    case 'already_in_organization':
      return 'Contul tău face deja parte dintr-o organizație, iar un cont poate aparține uneia singure.';
    case 'email_mismatch':
      return 'Invitația a fost trimisă pe altă adresă decât cea a contului tău.';
  }
  if (cause instanceof ApiHttpError && cause.status === 404) {
    return 'Invitația nu mai există. Cere una nouă adminului.';
  }
  return 'Nu am putut accepta invitația. Verifică conexiunea și încearcă din nou.';
}

const Frame = (props: { title: string; description?: ReactNode; children?: ReactNode }) => (
  <PublicFrame testId="accept-invitation-page" {...props} />
);

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Notice variant="destructive" data-testid="accept-error">
      {message}
    </Notice>
  );
}

function TermsNotice({ action }: { action: string }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      Prin {action} accepți{' '}
      <a className="underline" href="https://ssmusor.ro/termeni/" target="_blank" rel="noreferrer">
        Termenii și condițiile
      </a>{' '}
      și confirmi că ai luat la cunoștință{' '}
      <a
        className="underline"
        href="https://ssmusor.ro/confidentialitate/"
        target="_blank"
        rel="noreferrer"
      >
        Politica de confidențialitate
      </a>
      .
    </p>
  );
}

export function AcceptInvitationPage() {
  const { token } = invitationRoute.useSearch();
  const { request } = useApi();
  const { auth, session } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const lookup = useQuery({
    queryKey: ['invitation-lookup', token],
    queryFn: ({ signal }) => lookupInvitation({ token: token! }, { ...request, signal }),
    enabled: Boolean(token && request.baseUrl),
    retry: false,
    staleTime: Infinity,
  });

  if (!token || (lookup.error instanceof ApiHttpError && lookup.error.status === 404)) {
    return (
      <Frame
        title="Link de invitație invalid"
        description="Linkul este incomplet sau a fost înlocuit de o invitație mai nouă. Deschide cel mai recent email primit sau cere o invitație nouă adminului."
      />
    );
  }
  if (lookup.isError || !request.baseUrl) {
    return (
      <Frame
        title="Nu am putut încărca invitația"
        description="Verifică conexiunea și încearcă din nou."
      >
        <PublicFrameAction disabled={lookup.isFetching} onClick={() => void lookup.refetch()}>
          Încearcă din nou
        </PublicFrameAction>
      </Frame>
    );
  }
  if (lookup.isPending) {
    return (
      <Frame title="Se încarcă invitația…">
        <p role="status" className="sr-only">
          Se încarcă invitația…
        </p>
      </Frame>
    );
  }

  const invitation = lookup.data;
  const closed = closedMessages[invitation.status];
  if (closed) {
    return (
      <Frame title={closed.title} description={closed.text}>
        {invitation.status === 'accepted' && (
          <PublicFrameAction asChild data-testid="accept-go-login">
            <Link to={session ? '/dashboard' : '/autentificare'}>
              {session ? 'Deschide aplicația' : 'Autentifică-te'}
            </Link>
          </PublicFrameAction>
        )}
      </Frame>
    );
  }

  const signedInAs = session?.user.email?.toLowerCase();
  if (signedInAs && signedInAs !== invitation.email) {
    return (
      <Frame
        title="Ești autentificat cu alt cont"
        description={
          <>
            Invitația este pentru <strong className="text-foreground">{invitation.email}</strong>,
            iar tu ești autentificat ca <strong className="text-foreground">{signedInAs}</strong>.
            Deconectează-te ca să continui cu adresa invitată.
          </>
        }
      >
        <PublicFrameAction
          data-testid="accept-sign-out"
          disabled={signingOut}
          onClick={() => {
            setSigningOut(true);
            void auth.signOut().finally(() => setSigningOut(false));
          }}
        >
          {signingOut ? 'Se deconectează…' : 'Deconectează-te'}
        </PublicFrameAction>
      </Frame>
    );
  }

  const description = (
    <>
      {invitation.inviterName
        ? maskPeople`${invitation.inviterName} te invită`
        : 'Ai fost invitat(ă)'}{' '}
      în organizația <strong className="text-foreground">{invitation.organizationName}</strong>, ca{' '}
      {roleLabels[invitation.role].toLowerCase()}. Invitația este valabilă până pe{' '}
      {formatDay(invitation.expiresAt)}.
    </>
  );

  if (signedInAs)
    return <JoinForm token={token} invitation={invitation} description={description} />;
  if (invitation.accountExists) {
    return (
      <Frame title={`Intră în ${invitation.organizationName}`} description={description}>
        <p data-testid="accept-has-account" className="text-sm leading-relaxed">
          Ai deja un cont SSM Ușor cu adresa <strong>{invitation.email}</strong>. Autentifică-te și
          te aducem înapoi aici ca să accepți invitația.
        </p>
        <PublicFrameAction asChild data-testid="accept-login">
          <Link to="/autentificare" search={{ invitation: token }}>
            Autentifică-te ca să accepți
          </Link>
        </PublicFrameAction>
      </Frame>
    );
  }
  return <CreateAccountForm token={token} invitation={invitation} description={description} />;
}

interface AcceptFormProps {
  token: string;
  invitation: InvitationLookupResponse;
  description: ReactNode;
}

// The API creates the account already confirmed, because the token reached the invited
// mailbox, then we sign in with what was typed.
function CreateAccountForm({ token, invitation, description }: AcceptFormProps) {
  const { request } = useApi();
  const { auth } = useAuth();
  const { ref: captchaRef, withToken } = useCaptcha();
  const navigate = useNavigate();
  const accept = useAcceptInvitation({ request });
  const form = useForm<CreateAccountValues>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: { fullName: '', password: '' },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ fullName, password }) => {
    try {
      await accept.mutateAsync({
        data: { token, fullName, password, termsVersion: currentTermsVersion },
      });
    } catch (cause) {
      const body = apiErrorBody(cause);
      if (body?.issues?.some((issue) => issue.path === 'password')) {
        form.setError('password', {
          message: 'Parola este prea slabă. Alege una mai greu de ghicit.',
        });
      } else {
        form.setError('root.server', { message: acceptMessage(cause) });
      }
      return;
    }
    try {
      await withToken((token) => auth.signIn(invitation.email, password, token));
      await navigate({ to: '/dashboard', replace: true });
    } catch {
      // The account exists; only the automatic sign-in failed.
      await navigate({ to: '/autentificare', replace: true });
    }
  });

  return (
    <Frame title={`Alătură-te echipei ${invitation.organizationName}`} description={description}>
      <form
        ref={formRef}
        className="grid gap-5"
        aria-busy={isSubmitting}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <Field
          id="accept-email"
          label="Adresa de email"
          hint="Cu această adresă te vei autentifica."
        >
          <Input
            id="accept-email"
            data-testid="accept-email"
            className="h-11 bg-muted"
            value={invitation.email}
            readOnly
            autoComplete="username"
            aria-describedby="accept-email-hint"
          />
        </Field>
        <Field
          id="accept-full-name"
          label="Nume și prenume"
          mark="required"
          error={errors.fullName}
        >
          <Input
            id="accept-full-name"
            required
            data-testid="accept-full-name"
            className="h-11"
            autoComplete="name"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'accept-full-name-error' : undefined}
            {...form.register('fullName')}
          />
        </Field>
        <Field
          id="accept-password"
          label="Alege o parolă"
          mark="required"
          hint={newPasswordHint}
          error={errors.password}
        >
          <PasswordInput
            id="accept-password"
            required
            data-testid="accept-password"
            autoComplete="new-password"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'accept-password-error' : 'accept-password-hint'}
            {...form.register('password')}
          />
        </Field>
        <div ref={captchaRef} />
        <FormError message={errors.root?.server?.message} />
        <PublicFrameAction data-testid="accept-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Se creează contul…' : 'Creează contul și acceptă'}
        </PublicFrameAction>
        <TermsNotice action="crearea contului" />
      </form>
    </Frame>
  );
}

function JoinForm({ token, invitation, description }: AcceptFormProps) {
  const { request, queryClient } = useApi();
  const navigate = useNavigate();
  const me = useMe();
  const join = useJoinWithInvitation({ request });
  const needsName = me.isSuccess && !me.data.profile;
  const form = useForm<JoinValues>({
    resolver: needsName ? zodResolver(joinSchema) : undefined,
    defaultValues: { fullName: '' },
  });
  const formRef = useRevealErrors(form);
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ fullName }) => {
    try {
      await join.mutateAsync({
        data: {
          token,
          termsVersion: currentTermsVersion,
          ...(needsName ? { fullName } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
      await navigate({ to: '/organizatie/echipa', replace: true });
    } catch (cause) {
      form.setError('root.server', { message: acceptMessage(cause) });
    }
  });

  return (
    <Frame title={`Intră în ${invitation.organizationName}`} description={description}>
      <form
        ref={formRef}
        className="grid gap-5"
        aria-busy={isSubmitting}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <p data-testid="accept-signed-in" className="text-sm leading-relaxed">
          Ești autentificat ca <strong>{invitation.email}</strong>.
        </p>
        {needsName && (
          <Field
            id="accept-full-name"
            label="Nume și prenume"
            mark="required"
            error={errors.fullName}
          >
            <Input
              id="accept-full-name"
              required
              data-testid="accept-full-name"
              className="h-11"
              autoComplete="name"
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'accept-full-name-error' : undefined}
              {...form.register('fullName')}
            />
          </Field>
        )}
        <FormError message={errors.root?.server?.message} />
        <PublicFrameAction
          data-testid="accept-join"
          type="submit"
          disabled={isSubmitting || me.isPending}
        >
          {isSubmitting ? 'Se acceptă…' : 'Acceptă invitația'}
        </PublicFrameAction>
        <TermsNotice action="acceptarea invitației" />
      </form>
    </Frame>
  );
}
