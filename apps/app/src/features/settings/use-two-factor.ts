import { toast } from '@ssm-usor/ui/lib/toast';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { type TwoFactorEnrolment, verifiedSecondFactor } from '@/features/auth/auth-store';
import { codeFailureMessages, codeField } from '@/features/auth/second-factor';

type SetupState =
  | { kind: 'idle' }
  | { kind: 'starting'; replacing: boolean }
  | { kind: 'failed'; replacing: boolean }
  | { kind: 'enrolling'; enrolment: TwoFactorEnrolment; replacing: boolean };

export function useTwoFactor() {
  const { auth, session } = useAuth();
  const activeFactor = verifiedSecondFactor(session);
  const [setup, setSetup] = useState<SetupState>({ kind: 'idle' });
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disableError, setDisableError] = useState<string | null>(null);
  const [disabling, setDisabling] = useState(false);

  const attemptRef = useRef(0);
  const unverifiedFactorIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      if (unverifiedFactorIdRef.current) {
        void auth.cancelTwoFactorEnrolment(unverifiedFactorIdRef.current);
      }
    };
  }, [auth]);

  const startEnrolment = useCallback(
    async (replacing = false) => {
      const attempt = ++attemptRef.current;
      setSetup({ kind: 'starting', replacing });
      setCode('');
      setCodeError(null);
      try {
        const enrolment = await auth.startTwoFactorEnrolment();
        if (attemptRef.current !== attempt) {
          void auth.cancelTwoFactorEnrolment(enrolment.factorId);
          return;
        }
        unverifiedFactorIdRef.current = enrolment.factorId;
        setSetup({ kind: 'enrolling', enrolment, replacing });
      } catch {
        if (attemptRef.current !== attempt) return;
        setSetup({ kind: 'failed', replacing });
      }
    },
    [auth]
  );

  const cancelEnrolment = useCallback(() => {
    attemptRef.current += 1;
    if (unverifiedFactorIdRef.current) {
      const id = unverifiedFactorIdRef.current;
      unverifiedFactorIdRef.current = null;
      void auth.cancelTwoFactorEnrolment(id);
    }
    setSetup({ kind: 'idle' });
    setCode('');
    setCodeError(null);
  }, [auth]);

  const submitEnrolment = useCallback(async () => {
    if (setup.kind !== 'enrolling' || verifying) return false;
    const parsed = codeField.safeParse(code);
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? 'Introdu cele 6 cifre ale codului.');
      return false;
    }
    setVerifying(true);
    setCodeError(null);
    const result = await auth.completeTwoFactorEnrolment(
      setup.enrolment.factorId,
      parsed.data,
      setup.enrolment.replacingFactorIds
    );
    setVerifying(false);
    if (result !== 'verified') {
      setCode('');
      setCodeError(codeFailureMessages[result]);
      return false;
    }
    unverifiedFactorIdRef.current = null;
    const wasReplacing = setup.replacing;
    setSetup({ kind: 'idle' });
    setCode('');
    toast.success(
      wasReplacing
        ? 'Aplicația de autentificare a fost schimbată.'
        : 'Autentificarea în doi pași a fost activată.'
    );
    return true;
  }, [auth, code, setup, verifying]);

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
    setDisabling(false);
    if (result !== 'verified') {
      setDisableCode('');
      setDisableError(codeFailureMessages[result]);
      return;
    }
    setDisableOpen(false);
    setDisableCode('');
    toast.success('Autentificarea în doi pași a fost oprită.');
  }, [auth, disableCode, disabling]);

  return {
    activeFactor,
    setup,
    code,
    codeError,
    verifying,
    setCode: (value: string) => {
      setCode(value.replace(/\D/g, '').slice(0, 6));
      if (codeError) setCodeError(null);
    },
    startEnrolment,
    cancelEnrolment,
    submitEnrolment,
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
    hasUnsaved: setup.kind === 'enrolling',
    busy: setup.kind === 'starting' || verifying || disabling,
  };
}

export type TwoFactorControls = ReturnType<typeof useTwoFactor>;
