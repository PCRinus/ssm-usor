import { createFileRoute, Link, Navigate, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { PublicFrame, PublicFrameAction } from '@/app/public-frame';
import { useAuth } from '@/features/auth/auth-context';
import {
  forgetGoogleSignInOrigin,
  readGoogleSignInOrigin,
} from '@/features/auth/google-sign-in-origin';

// Public: Supabase sends the browser back here from Google with a one-time code, or with
// `error` when the person cancelled or Google refused (ADR 027).
export const Route = createFileRoute('/auth/callback')({
  staticData: { title: 'Autentificare cu Google' },
  validateSearch: z.object({
    code: z.string().optional(),
    error: z.string().optional(),
    error_code: z.string().optional(),
  }),
  component: GoogleCallbackPage,
});

function GoogleCallbackPage() {
  const { code, error, error_code: errorCode } = Route.useSearch();
  const { auth } = useAuth();
  const navigate = useNavigate();
  const [origin] = useState(readGoogleSignInOrigin);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!code) return;
    let current = true;
    auth.completeOAuth(code).then(
      () => {
        if (!current) return;
        forgetGoogleSignInOrigin();
        void (origin.invitation
          ? navigate({
              to: '/invitatie',
              search: { token: origin.invitation },
              replace: true,
            })
          : navigate({ to: '/dashboard', replace: true }));
      },
      () => {
        if (current) setFailed(true);
      }
    );
    return () => {
      current = false;
    };
  }, [auth, code, navigate, origin]);

  // Supabase reports its own refusals, such as a blocked account, as `access_denied` too, but
  // with an `error_code`; only Google's cancel arrives without one.
  if (error === 'access_denied' && !errorCode) return <Navigate to={origin.from} replace />;

  if (!code || failed) {
    return (
      <PublicFrame
        testId="google-callback-failed"
        title="Autentificarea cu Google nu a reușit"
        description="Google nu a confirmat contul sau linkul a expirat. Încearcă din nou."
      >
        <PublicFrameAction asChild data-testid="google-callback-retry">
          <Link to={origin.from} replace>
            Înapoi
          </Link>
        </PublicFrameAction>
      </PublicFrame>
    );
  }

  return (
    <PublicFrame testId="google-callback" title="Se finalizează autentificarea…">
      <p role="status" className="sr-only">
        Se finalizează autentificarea cu Google…
      </p>
    </PublicFrame>
  );
}
