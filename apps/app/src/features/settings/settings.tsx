import { useBlocker } from '@tanstack/react-router';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadFailed } from '@/components/load-failed';
import { ChangePasswordCard } from '@/features/account/change-password-card';
import { ProfileCard } from '@/features/account/profile-card';
import { useChangePasswordForm } from '@/features/account/use-change-password-form';
import { useMe } from '@/features/account/use-me';
import { useProfileForm } from '@/features/account/use-profile-form';
import { useFocusRequest } from '@/features/missing-data/focus';
import { SetupGuideSection } from '@/features/setup-guide/setup-guide-section';

import { AnalyticsChoicesSection } from './analytics-choices-section';
import { DocumentBrandingSection } from './document-branding-section';
import { SettingsPage } from './settings-page';
import { opensSettings, type SettingsSection, visibleSettingsSections } from './settings-search';
import { SettingsWindow } from './settings-window';
import { TwoFactorSection } from './two-factor-section';
import { useCloseSettings, useSettingsField } from './use-settings';
import { useTwoFactor } from './use-two-factor';

// The forms live above both views: a phone turned on its side crosses from the page to the
// window, and moving between sections unmounts the fields.
export function Settings({ section: asked, phone }: { section: SettingsSection; phone: boolean }) {
  const me = useMe();
  const impersonating = me.isSuccess ? Boolean(me.data.impersonation) : undefined;
  const sections = visibleSettingsSections(impersonating);
  const section =
    asked === 'securitate' || asked === 'confidentialitate'
      ? impersonating === true
        ? 'profil'
        : asked
      : sections.includes(asked)
        ? asked
        : 'profil';
  const field = useSettingsField();
  const close = useCloseSettings();
  const profileForm = useProfileForm(me.data);
  const passwordForm = useChangePasswordForm();
  const twoFactor = useTwoFactor({
    canReadRecoveryCodes: section === 'securitate' && me.isSuccess && !me.data.impersonation,
  });
  const profileChanged = profileForm.formState.isDirty;
  const saving =
    profileForm.formState.isSubmitting || passwordForm.formState.isSubmitting || twoFactor.busy;

  // The current password alone does not count: browsers fill it in by themselves.
  const unsaved = () =>
    saving ||
    profileChanged ||
    passwordForm.getValues(['newPassword', 'code']).some(Boolean) ||
    twoFactor.hasUnsaved;
  const leaving = useBlocker({
    shouldBlockFn: ({ next }) => !opensSettings(next) && unsaved(),
    enableBeforeUnload: unsaved,
    withResolver: true,
  });

  useFocusRequest(section === 'profil' && field !== undefined, {
    ready: !me.isPending,
    field: field === 'professional-title' ? 'profile-professional-title' : 'profile-full-name',
    param: 'camp',
  });

  const content =
    section === 'ghiduri' ? (
      <SetupGuideSection onReopened={phone ? undefined : close} />
    ) : section === 'documente' ? (
      <DocumentBrandingSection />
    ) : section === 'confidentialitate' ? (
      <AnalyticsChoicesSection />
    ) : section === 'securitate' ? (
      me.isPending ? (
        <p role="status" data-testid="security-loading">
          Se încarcă setările de securitate…
        </p>
      ) : me.isError ? (
        <LoadFailed error={me.error} busy={me.isFetching} onRetry={() => void me.refetch()}>
          Nu am putut încărca setările de securitate.
        </LoadFailed>
      ) : (
        <div className="grid gap-8">
          <TwoFactorSection state={twoFactor} />
          {me.data.user.email && (
            <ChangePasswordCard form={passwordForm} email={me.data.user.email} />
          )}
        </div>
      )
    ) : me.isPending ? (
      <p role="status" data-testid="profile-loading">
        Se încarcă profilul…
      </p>
    ) : me.isError ? (
      <LoadFailed error={me.error} busy={me.isFetching} onRetry={() => void me.refetch()}>
        Nu am putut încărca profilul.
      </LoadFailed>
    ) : (
      <ProfileCard form={profileForm} email={me.data.user.email ?? ''} />
    );

  return (
    <>
      {phone ? (
        <SettingsPage section={section} sections={sections}>
          {content}
        </SettingsPage>
      ) : (
        // Closing while a save runs would unmount the form, and with it the failure it shows.
        <SettingsWindow section={section} sections={sections} onClose={() => !saving && close()}>
          {content}
        </SettingsWindow>
      )}
      <ConfirmDialog
        open={leaving.status === 'blocked'}
        testId="settings-unsaved"
        title={saving ? 'Se salvează modificările…' : 'Închizi setările fără să salvezi?'}
        confirmLabel="Închide fără salvare"
        pendingLabel="Se salvează…"
        busy={saving}
        cancelLabel="Rămâi în setări"
        onConfirm={() => {
          if (saving) return;
          twoFactor.cancelEnrolment();
          leaving.proceed?.();
        }}
        onClose={() => leaving.reset?.()}
      >
        {saving
          ? 'Așteaptă finalizarea operațiunii înainte să închizi setările.'
          : 'Ce ai completat și nu ai salvat se pierde.'}
      </ConfirmDialog>
    </>
  );
}
