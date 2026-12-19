import { toast } from '@ssm-usor/ui/lib/toast';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  clearTwoFactorRecoveryCodes,
  generateTwoFactorRecoveryCodes,
  getGetTwoFactorRecoveryCodesQueryKey,
  type TwoFactorRecoveryStatus,
  useGetTwoFactorRecoveryCodes,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useAuth } from '@/features/auth/auth-context';
import {
  type TwoFactorEnrolment,
  type TwoFactorRefreshExpectation,
  verifiedSecondFactor,
} from '@/features/auth/auth-store';
import { codeFailureMessages, codeField } from '@/features/auth/second-factor';

type SetupState =
  | { kind: 'idle' }
  | { kind: 'reauth' }
  | { kind: 'starting'; replacingFactorId?: string }
  | { kind: 'failed'; replacingFactorId?: string }
  | {
      kind: 'enrolling';
      enrolment: TwoFactorEnrolment;
      replacing: boolean;
      factorMissing?: boolean;
    }
  | { kind: 'cleanup-failed'; factorId: string; remainingOldFactorIds: readonly string[] }
  | {
      kind: 'refresh-failed';
      action: 'enable' | 'replace' | 'disable';
      expectation: TwoFactorRefreshExpectation;
    };

export function useTwoFactor({
  canReadRecoveryCodes = false,
}: { canReadRecoveryCodes?: boolean } = {}) {
  const { auth, session } = useAuth();
  const { request, ready, key, queryClient } = useApi();
  const activeFactor = verifiedSecondFactor(session);
  const [setup, setSetup] = useState<SetupState>({ kind: 'idle' });
  const [reauthCode, setReauthCode] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthing, setReauthing] = useState(false);

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const [recoveryCodesState, setRecoveryCodesState] = useState<{
    userId: string;
    codes: string[];
  } | null>(null);
  const [generatingCodes, setGeneratingCodes] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);
  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);

  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disableError, setDisableError] = useState<string | null>(null);
  const [disabling, setDisabling] = useState(false);

  const mountedRef = useRef(true);
  const attemptRef = useRef(0);
  const unverifiedFactorIdRef = useRef<string | null>(null);
  const currentUserId = session?.user.id;
  const userIdRef = useRef<string | undefined>(currentUserId);

  useEffect(() => {
    userIdRef.current = currentUserId;
  }, [currentUserId]);

  const recoveryCodes =
    recoveryCodesState && recoveryCodesState.userId === currentUserId
      ? recoveryCodesState.codes
      : null;

  const recoveryQueryKey = key(getGetTwoFactorRecoveryCodesQueryKey());
  const recoveryStatusQuery = useGetTwoFactorRecoveryCodes({
    request,
    query: {
      queryKey: recoveryQueryKey,
      enabled: ready && canReadRecoveryCodes && Boolean(activeFactor),
    },
  });

  const generateFreshRecoveryCodes = useCallback(
    async ({ silentOnError = false } = {}) => {
      const targetUserId = userIdRef.current;
      if (!targetUserId) return false;
      setGeneratingCodes(true);
      setCodesError(null);
      try {
        const generated = await generateTwoFactorRecoveryCodes(request);
        if (!mountedRef.current || userIdRef.current !== targetUserId) return false;
        setRecoveryCodesState({ userId: targetUserId, codes: generated.codes });
        queryClient.setQueryData<TwoFactorRecoveryStatus>(recoveryQueryKey, {
          remaining: generated.remaining,
          generatedAt: generated.generatedAt,
        });
        return true;
      } catch {
        if (!mountedRef.current || userIdRef.current !== targetUserId) return false;
        if (!silentOnError) {
          setCodesError(
            'Nu am putut genera codurile de recuperare. Verifică conexiunea și încearcă din nou.'
          );
        }
        return false;
      } finally {
        if (mountedRef.current) setGeneratingCodes(false);
      }
    },
    [queryClient, recoveryQueryKey, request]
  );

  const clearStoredRecoveryCodes = useCallback(() => {
    setRecoveryCodesState(null);
    setCodesError(null);
    queryClient.setQueryData<TwoFactorRecoveryStatus>(recoveryQueryKey, {
      remaining: 0,
      generatedAt: null,
    });
    void clearTwoFactorRecoveryCodes(request).catch(() => undefined);
  }, [queryClient, recoveryQueryKey, request]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
      if (unverifiedFactorIdRef.current) {
        void auth.cancelTwoFactorEnrolment(unverifiedFactorIdRef.current);
      }
    };
  }, [auth]);

  const startEnrolment = useCallback(
    async (options?: { replacingFactorId?: string }) => {
      const replacingFactorId = options?.replacingFactorId;
      const attempt = ++attemptRef.current;
      setSetup({ kind: 'starting', replacingFactorId });
      setCode('');
      setCodeError(null);
      try {
        const result = await auth.startTwoFactorEnrolment(options);
        if (attemptRef.current !== attempt || !mountedRef.current) {
          if (result.status === 'started') {
            void auth.cancelTwoFactorEnrolment(result.enrolment.factorId);
          }
          return;
        }
        if (result.status === 'already-enabled') {
          setSetup({ kind: 'idle' });
          toast.info('Autentificarea în doi pași este deja activă pe acest cont.');
          return;
        }
        if (result.status === 'refresh-failed') {
          setSetup({
            kind: 'refresh-failed',
            action: 'enable',
            expectation: { kind: 'enabled', userId: result.userId, factorId: result.factorId },
          });
          return;
        }
        if (result.status === 'reauth-required') {
          setSetup({ kind: 'reauth' });
          setReauthCode('');
          setReauthError('Confirmă din nou cu codul curent din aplicația de autentificare.');
          return;
        }
        unverifiedFactorIdRef.current = result.enrolment.factorId;
        setSetup({
          kind: 'enrolling',
          enrolment: result.enrolment,
          replacing: Boolean(replacingFactorId),
        });
      } catch {
        if (attemptRef.current !== attempt || !mountedRef.current) return;
        setSetup({ kind: 'failed', replacingFactorId });
      }
    },
    [auth]
  );

  const beginReconfigure = useCallback(() => {
    setSetup({ kind: 'reauth' });
    setReauthCode('');
    setReauthError(null);
  }, []);

  const submitReauth = useCallback(async () => {
    if (setup.kind !== 'reauth' || reauthing) return false;
    const parsed = codeField.safeParse(reauthCode);
    if (!parsed.success) {
      setReauthError(parsed.error.issues[0]?.message ?? 'Introdu cele 6 cifre ale codului.');
      return false;
    }
    setReauthing(true);
    setReauthError(null);
    const result = await auth.verifyReplacementFactor(parsed.data);
    if (!mountedRef.current) return false;
    setReauthing(false);
    if (result.status !== 'verified') {
      setReauthCode('');
      setReauthError(codeFailureMessages[result.reason]);
      return false;
    }
    setReauthCode('');
    await startEnrolment({ replacingFactorId: result.factorId });
    return true;
  }, [auth, reauthCode, reauthing, setup.kind, startEnrolment]);

  const cancelEnrolment = useCallback(() => {
    if (verifying || reauthing || retrying) return;
    attemptRef.current += 1;
    if (unverifiedFactorIdRef.current) {
      const id = unverifiedFactorIdRef.current;
      unverifiedFactorIdRef.current = null;
      void auth.cancelTwoFactorEnrolment(id);
    }
    setSetup({ kind: 'idle' });
    setReauthCode('');
    setReauthError(null);
    setCode('');
    setCodeError(null);
  }, [auth, reauthing, retrying, verifying]);

  const submitEnrolment = useCallback(async () => {
    if (setup.kind !== 'enrolling' || verifying) return false;
    const parsed = codeField.safeParse(code);
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? 'Introdu cele 6 cifre ale codului.');
      return false;
    }
    // Transfer ownership away from cancellation cleanup before verification starts so closing or
    // navigating mid-request can never unenroll a factor that may already be verified.
    const { enrolment, replacing } = setup;
    unverifiedFactorIdRef.current = null;
    setVerifying(true);
    setCodeError(null);
    const result = await auth.completeTwoFactorEnrolment(
      enrolment.factorId,
      parsed.data,
      enrolment.replacingFactorIds
    );
    if (!mountedRef.current) return result.status === 'verified';
    setVerifying(false);

    if (result.status === 'already-enabled') {
      setSetup({ kind: 'idle' });
      setCode('');
      toast.info('Autentificarea în doi pași este deja activă pe acest cont.');
      return true;
    }
    if (result.status === 'failed') {
      if (result.reason === 'invalid' || result.reason === 'rate-limited') {
        unverifiedFactorIdRef.current = enrolment.factorId;
      }
      if (result.reason === 'factor-missing') {
        setSetup({ kind: 'enrolling', enrolment, replacing, factorMissing: true });
      }
      setCode('');
      setCodeError(codeFailureMessages[result.reason]);
      return false;
    }
    if (result.status === 'cleanup-failed') {
      setCode('');
      setSetup({
        kind: 'cleanup-failed',
        factorId: result.factorId,
        remainingOldFactorIds: result.remainingOldFactorIds,
      });
      return false;
    }
    if (result.status === 'refresh-failed') {
      setCode('');
      setSetup({
        kind: 'refresh-failed',
        action: replacing ? 'replace' : 'enable',
        expectation: {
          kind: 'enabled',
          userId: result.userId,
          factorId: result.factorId,
          removedFactorIds: enrolment.replacingFactorIds,
        },
      });
      return false;
    }

    setSetup({ kind: 'idle' });
    setCode('');
    toast.success(
      replacing
        ? 'Aplicația de autentificare a fost schimbată.'
        : 'Autentificarea în doi pași a fost activată.'
    );
    if (!replacing) {
      void generateFreshRecoveryCodes({ silentOnError: true });
    }
    return true;
  }, [auth, code, generateFreshRecoveryCodes, setup, verifying]);

  const retryCleanup = useCallback(async () => {
    if (setup.kind !== 'cleanup-failed' || retrying) return;
    const { factorId, remainingOldFactorIds } = setup;
    setRetrying(true);
    const result = await auth.removeReplacedFactors(remainingOldFactorIds, factorId);
    if (!mountedRef.current) return;
    setRetrying(false);
    if (result.status === 'cleanup-failed') {
      setSetup({
        kind: 'cleanup-failed',
        factorId,
        remainingOldFactorIds: result.remainingFactorIds,
      });
      return;
    }
    if (result.status === 'refresh-failed') {
      setSetup({
        kind: 'refresh-failed',
        action: 'replace',
        expectation: {
          kind: 'enabled',
          userId: result.userId,
          factorId,
          removedFactorIds: remainingOldFactorIds,
        },
      });
      return;
    }
    if (result.status === 'active-factor-missing') {
      setSetup({ kind: 'idle' });
      toast.error(
        'Starea autentificării în doi pași s-a schimbat între timp. Verifică starea afișată mai jos.'
      );
      return;
    }
    setSetup({ kind: 'idle' });
    toast.success('Aplicația de autentificare a fost schimbată.');
  }, [auth, retrying, setup]);

  const retryRefresh = useCallback(async () => {
    if (setup.kind !== 'refresh-failed' || retrying) return;
    const { action, expectation } = setup;
    setRetrying(true);
    const result = await auth.refreshTwoFactorSession(expectation);
    if (!mountedRef.current) return;
    setRetrying(false);
    if (result.status === 'refresh-failed') return;
    if (result.status === 'session-changed') {
      setSetup({ kind: 'idle' });
      return;
    }
    if (result.status === 'mismatch') {
      if (
        action === 'replace' &&
        expectation.kind === 'enabled' &&
        result.remainingFactorIds.length > 0
      ) {
        setSetup({
          kind: 'cleanup-failed',
          factorId: expectation.factorId,
          remainingOldFactorIds: result.remainingFactorIds,
        });
        return;
      }
      setSetup({ kind: 'idle' });
      toast.error(
        'Starea autentificării în doi pași s-a schimbat între timp. Verifică starea afișată mai jos.'
      );
      return;
    }
    setSetup({ kind: 'idle' });
    if (action === 'disable') clearStoredRecoveryCodes();
    toast.success(
      action === 'disable'
        ? 'Autentificarea în doi pași a fost oprită.'
        : action === 'replace'
          ? 'Aplicația de autentificare a fost schimbată.'
          : 'Autentificarea în doi pași a fost activată.'
    );
  }, [auth, clearStoredRecoveryCodes, retrying, setup]);

  const openDisable = useCallback(() => {
    setDisableOpen(true);
    setDisableCode('');
    setDisableError(null);
  }, []);

  const closeDisable = useCallback(() => {
    if (disabling) return;
    setDisableOpen(false);
    setDisableCode('');
    setDisableError(null);
  }, [disabling]);

  const submitDisable = useCallback(async () => {
    if (disabling) return;
    const parsed = codeField.safeParse(disableCode);
    if (!parsed.success) {
      setDisableError(parsed.error.issues[0]?.message ?? 'Introdu cele 6 cifre ale codului.');
      return;
    }
    setDisabling(true);
    setDisableError(null);
    const result = await auth.disableTwoFactor(parsed.data);
    if (!mountedRef.current) return;
    setDisabling(false);
    if (result.status === 'failed') {
      setDisableCode('');
      setDisableError(codeFailureMessages[result.reason]);
      return;
    }
    if (result.status === 'partial') {
      setDisableCode('');
      setDisableError(
        'Nu am putut dezactiva complet autentificarea în doi pași. Încearcă din nou.'
      );
      return;
    }
    if (result.status === 'refresh-failed') {
      setDisableOpen(false);
      setDisableCode('');
      setSetup({
        kind: 'refresh-failed',
        action: 'disable',
        expectation: { kind: 'disabled', userId: result.userId },
      });
      return;
    }
    setDisableOpen(false);
    setDisableCode('');
    clearStoredRecoveryCodes();
    toast.success('Autentificarea în doi pași a fost oprită.');
  }, [auth, clearStoredRecoveryCodes, disableCode, disabling]);

  const requestRegenerateCodes = useCallback(() => {
    if ((recoveryStatusQuery.data?.remaining ?? 0) > 0) {
      setRegenerateConfirmOpen(true);
    } else {
      void generateFreshRecoveryCodes();
    }
  }, [generateFreshRecoveryCodes, recoveryStatusQuery.data?.remaining]);

  const confirmRegenerateCodes = useCallback(async () => {
    setRegenerateConfirmOpen(false);
    await generateFreshRecoveryCodes();
  }, [generateFreshRecoveryCodes]);

  const dismissRecoveryCodes = useCallback(() => {
    setRecoveryCodesState(null);
    setCodesError(null);
  }, []);

  return {
    activeFactor,
    setup,
    reauthCode,
    reauthError,
    reauthing,
    setReauthCode: (value: string) => {
      setReauthCode(value.replace(/\D/g, '').slice(0, 6));
      if (reauthError) setReauthError(null);
    },
    beginReconfigure,
    submitReauth,
    code,
    codeError,
    verifying,
    retrying,
    setCode: (value: string) => {
      setCode(value.replace(/\D/g, '').slice(0, 6));
      if (codeError) setCodeError(null);
    },
    startEnrolment,
    cancelEnrolment,
    submitEnrolment,
    retryCleanup,
    retryRefresh,
    disableOpen,
    disableCode,
    disableError,
    disabling,
    setDisableCode: (value: string) => {
      setDisableCode(value.replace(/\D/g, '').slice(0, 6));
      if (disableError) setDisableError(null);
    },
    openDisable,
    closeDisable,
    submitDisable,
    recoveryCodes,
    recoveryStatus: recoveryStatusQuery.data,
    recoveryStatusLoading: recoveryStatusQuery.isPending,
    generatingCodes,
    codesError,
    regenerateConfirmOpen,
    setRegenerateConfirmOpen,
    requestRegenerateCodes,
    confirmRegenerateCodes,
    dismissRecoveryCodes,
    hasUnsaved:
      setup.kind === 'enrolling' ||
      setup.kind === 'reauth' ||
      setup.kind === 'cleanup-failed' ||
      setup.kind === 'refresh-failed' ||
      recoveryCodes !== null,
    busy:
      setup.kind === 'starting' ||
      reauthing ||
      verifying ||
      disabling ||
      retrying ||
      generatingCodes,
  };
}

export type TwoFactorControls = ReturnType<typeof useTwoFactor>;
