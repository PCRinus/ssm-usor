import type { AdminMemberListItem } from '@ssm-usor/contracts/admin-impersonation';
import {
  adminResetMfaErrorReasons,
  maxImpersonationReasonLength,
} from '@ssm-usor/contracts/admin-impersonation-constants';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Label } from '@ssm-usor/ui/components/label';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { type FormEvent, type RefObject, useState } from 'react';

import { apiErrorBody, isRefusedByApi } from '@/api/http';

import { resetMemberMfa, roleLabels } from './api';

const reasonRequired = 'Give the reason for resetting this member’s two-factor authentication.';

const resetKey = ['admin', 'members', 'reset-mfa'] as const;

const counterFrom = 400;

function refusalOf(error: Error): { reason?: string; general?: string } {
  if (isRefusedByApi(error)) {
    return { general: 'This account may not reset two-factor authentication. Sign in again.' };
  }
  const body = apiErrorBody(error);
  if (body?.error === 'validation_error') {
    const reason = body.issues?.find((issue) => issue.path === 'reason');
    const other = body.issues?.find((issue) => issue.path !== 'reason');
    return {
      reason: reason
        ? `A reason of 1 to ${maxImpersonationReasonLength} characters is required.`
        : undefined,
      general:
        other || !reason ? 'The request was refused. Reload the page and try again.' : undefined,
    };
  }
  if (body?.reason === adminResetMfaErrorReasons.targetNotMember) {
    return { general: 'This account no longer belongs to an organization.' };
  }
  if (body?.reason === adminResetMfaErrorReasons.targetIsSelf) {
    return { general: 'This is your own account. Use the documented recovery flow instead.' };
  }
  if (body?.reason === adminResetMfaErrorReasons.mfaNotEnabled) {
    return { general: 'This member does not have two-factor authentication enabled.' };
  }
  return {
    general: 'Two-factor authentication could not be reset. Check the connection and try again.',
  };
}

export function ResetMfaDialog({
  member,
  onClose,
  onReset,
  opener,
}: {
  member: AdminMemberListItem | null;
  onClose: () => void;
  onReset: (member: AdminMemberListItem) => void;
  opener: RefObject<HTMLElement | null>;
}) {
  const resetting = useIsMutating({ mutationKey: resetKey }) > 0;
  return (
    <Dialog open={member !== null} onOpenChange={(open) => !open && !resetting && onClose()}>
      <DialogContent
        data-testid="reset-mfa-dialog"
        onCloseAutoFocus={(event) => {
          if (!opener.current?.isConnected) return;
          event.preventDefault();
          opener.current.focus();
        }}
      >
        {member && (
          <ResetMfaForm key={member.userId} member={member} onClose={onClose} onReset={onReset} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResetMfaForm({
  member,
  onClose,
  onReset,
}: {
  member: AdminMemberListItem;
  onClose: () => void;
  onReset: (member: AdminMemberListItem) => void;
}) {
  const { apiRequest } = useRouteContext({ from: '__root__' });
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);

  const mutation = useMutation({
    mutationKey: resetKey,
    mutationFn: () => resetMemberMfa(member.userId, { reason: reason.trim() }, apiRequest),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
      onReset(member);
      onClose();
    },
  });

  const refusal = mutation.error ? refusalOf(mutation.error) : {};
  const reasonError = tried && !reason.trim() ? reasonRequired : refusal.reason;
  const atLimit = reason.length >= maxImpersonationReasonLength;
  const describedBy =
    [
      reasonError && 'reset-mfa-reason-error',
      reason.length >= counterFrom && 'reset-mfa-reason-count',
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setTried(true);
      return;
    }
    mutation.mutate();
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Reset 2FA for {member.fullName ?? member.email ?? 'this member'}</DialogTitle>
        <DialogDescription>
          Removes this member’s authenticator app and recovery codes so they can sign in and set up
          a new authenticator.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="mt-4 space-y-4">
        <dl
          data-testid="reset-mfa-member"
          className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
        >
          <dt className="text-muted-foreground">Name</dt>
          <dd className="break-words">{member.fullName ?? '—'}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd className="break-all">{member.email ?? '—'}</dd>
          <dt className="text-muted-foreground">Organization</dt>
          <dd className="break-words">{member.organization.name}</dd>
          <dt className="text-muted-foreground">Role</dt>
          <dd>{roleLabels[member.role]}</dd>
        </dl>
        <div className="space-y-1.5">
          <Label htmlFor="reset-mfa-reason">Reason</Label>
          <Textarea
            id="reset-mfa-reason"
            data-testid="reset-mfa-reason"
            value={reason}
            maxLength={maxImpersonationReasonLength}
            rows={3}
            className="max-h-40"
            required
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              setReason(event.target.value);
              if (refusal.reason) mutation.reset();
            }}
          />
          {reasonError && (
            <p
              id="reset-mfa-reason-error"
              data-testid="reset-mfa-reason-error"
              className="text-destructive text-sm"
            >
              {reasonError}
            </p>
          )}
          {reason.length >= counterFrom && (
            <p
              id="reset-mfa-reason-count"
              data-testid="reset-mfa-reason-count"
              aria-live={atLimit ? 'polite' : 'off'}
              className={atLimit ? 'text-sm font-medium' : 'text-muted-foreground text-sm'}
            >
              {atLimit
                ? `${maxImpersonationReasonLength} of ${maxImpersonationReasonLength} characters: the limit is reached, and nothing more is taken.`
                : `${reason.length} of ${maxImpersonationReasonLength} characters`}
            </p>
          )}
        </div>
        <p className="text-muted-foreground text-sm">
          The reset is recorded in the audit log, and an email notification is sent to the member’s
          address.
        </p>
        {refusal.general && (
          <Notice variant="destructive" data-testid="reset-mfa-error">
            {refusal.general}
          </Notice>
        )}
      </DialogBody>
      <DialogFooter className="mt-4">
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive-soft"
          data-testid="reset-mfa-submit"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? 'Resetting…' : 'Reset 2FA'}
        </Button>
      </DialogFooter>
    </form>
  );
}
