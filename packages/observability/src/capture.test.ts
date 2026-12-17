import { describe, expect, it } from 'vitest';

import { allowedCapture, type CaptureChoices, captureChoicesRead, choiceAllows } from './capture';

const currentNoticeVersion = '2026-12-17';
const granted = { granted: true, noticeVersion: currentNoticeVersion };
const refused = { granted: false, noticeVersion: currentNoticeVersion };
const none = { analytics: false, replay: false };

const allowed = (choices: CaptureChoices, impersonating = false) =>
  allowedCapture({ read: { status: 'loaded', choices }, currentNoticeVersion, impersonating });

describe('allowed capture', () => {
  it.each([true, false])('follows the default %s where nothing was chosen', (grantedByDefault) => {
    expect(allowed({ grantedByDefault, analytics: null, replay: null })).toEqual({
      analytics: grantedByDefault,
      replay: grantedByDefault,
    });
  });

  it.each([
    [granted, granted],
    [granted, refused],
    [refused, granted],
    [refused, refused],
  ])('keeps the two purposes apart (%o, %o)', (analytics, replay) => {
    for (const grantedByDefault of [true, false]) {
      expect(allowed({ grantedByDefault, analytics, replay })).toEqual({
        analytics: analytics.granted,
        replay: replay.granted,
      });
    }
  });

  it('never lets an answer to one purpose decide the unanswered one', () => {
    expect(allowed({ grantedByDefault: true, analytics: refused, replay: null })).toEqual({
      analytics: false,
      replay: true,
    });
    expect(allowed({ grantedByDefault: false, analytics: null, replay: granted })).toEqual({
      analytics: false,
      replay: true,
    });
  });

  it('is off for a purpose or a default the payload does not carry', () => {
    const withoutReplay = { grantedByDefault: true, analytics: granted } as CaptureChoices;
    expect(allowed(withoutReplay)).toEqual({ analytics: true, replay: false });
    const withoutDefault = { analytics: null, replay: null } as unknown as CaptureChoices;
    expect(allowed(withoutDefault)).toEqual(none);
  });

  it('is off until the choices are read and when they cannot be', () => {
    for (const status of ['loading', 'failed'] as const) {
      expect(
        allowedCapture({ read: { status }, currentNoticeVersion, impersonating: false })
      ).toEqual(none);
    }
  });

  it('is off during impersonation whatever the choices say', () => {
    expect(allowed({ grantedByDefault: true, analytics: granted, replay: granted }, true)).toEqual(
      none
    );
  });
});

describe('a choice made under another notice', () => {
  const choices = (choice: { granted: boolean; noticeVersion: string }): CaptureChoices => ({
    grantedByDefault: true,
    analytics: choice,
    replay: choice,
  });

  it('counts a grant under an earlier notice as off', () => {
    const earlier = choices({ granted: true, noticeVersion: '2026-10-01' });
    expect(choiceAllows(earlier, 'replay', currentNoticeVersion)).toBe(false);
  });

  it('keeps a grant under a later notice, read by an older build', () => {
    const later = choices({ granted: true, noticeVersion: '2027-01-10' });
    expect(choiceAllows(later, 'replay', currentNoticeVersion)).toBe(true);
  });

  it.each(['2026-10-01', '2027-01-10'])('keeps a refusal from %s', (noticeVersion) => {
    const other = choices({ granted: false, noticeVersion });
    expect(choiceAllows(other, 'analytics', currentNoticeVersion)).toBe(false);
  });
});

describe('the state of the read', () => {
  const analyticsChoices = { grantedByDefault: true, analytics: null, replay: null };

  it('passes on the choices of a successful read', () => {
    expect(
      captureChoicesRead({ isPending: false, isError: false, data: { analyticsChoices } })
    ).toEqual({ status: 'loaded', choices: analyticsChoices });
  });

  it('is loading before the first answer', () => {
    expect(captureChoicesRead({ isPending: true, isError: false, data: undefined })).toEqual({
      status: 'loading',
    });
  });

  it('has failed when the API could not read the choices', () => {
    expect(
      captureChoicesRead({ isPending: false, isError: false, data: { analyticsChoices: null } })
    ).toEqual({ status: 'failed' });
  });

  it('has failed when a refetch failed, though the earlier answer is still there', () => {
    expect(
      captureChoicesRead({ isPending: false, isError: true, data: { analyticsChoices } })
    ).toEqual({ status: 'failed' });
  });
});
