import type { Toaster } from '@ssm-usor/ui/components/sonner';
import { type ComponentProps, useSyncExternalStore } from 'react';

import type { GuideView } from './guide-storage';

export interface GuideFootprint {
  view: GuideView;
  phone: boolean;
}

let footprint: GuideFootprint | null = null;
const listeners = new Set<() => void>();

export function setGuideFootprint(next: GuideFootprint | null) {
  if (next?.view === footprint?.view && next?.phone === footprint?.phone) return;
  footprint = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getFootprint = () => footprint;

const guideInset = 24;
const gap = 16;
const width: Record<GuideView, number> = { expanded: 372, collapsed: 340 };
export const guidePhoneBarClearance = 'calc(9.5rem + env(safe-area-inset-bottom, 0px))';
const wayBackDesktopBottom = 'calc(5.25rem + env(safe-area-inset-bottom, 0px))';
const wayBackPhoneBottom = 'calc(12.25rem + env(safe-area-inset-bottom, 0px))';
const wayBackAbovePhoneGuideBottom = 'calc(21.75rem + env(safe-area-inset-bottom, 0px))';

export const guideDesktopClearance = (view: GuideView) => guideInset + width[view] + gap;

export function useGuideFootprint() {
  return useSyncExternalStore(subscribe, getFootprint, getFootprint);
}

export function combineToasterOffset(
  guide: GuideFootprint | null,
  wayBackBarVisible: boolean
): Pick<ComponentProps<typeof Toaster>, 'offset' | 'mobileOffset'> {
  if (!wayBackBarVisible) {
    if (!guide) return {};
    if (!guide.phone) return { offset: { right: guideDesktopClearance(guide.view) } };
    // The sheet dims the page under it, so a toast may cover it.
    if (guide.view === 'expanded') return {};
    // Sonner's mobile layout starts at 600 px and the app's phone layout at 768 px.
    return {
      offset: { bottom: guidePhoneBarClearance },
      mobileOffset: { bottom: guidePhoneBarClearance },
    };
  }
  if (!guide || (guide.phone && guide.view === 'expanded')) {
    return {
      offset: { bottom: wayBackDesktopBottom },
      mobileOffset: { bottom: wayBackPhoneBottom },
    };
  }
  if (!guide.phone) {
    return {
      offset: { right: guideDesktopClearance(guide.view), bottom: wayBackDesktopBottom },
      mobileOffset: { bottom: wayBackPhoneBottom },
    };
  }
  return {
    offset: { bottom: wayBackAbovePhoneGuideBottom },
    mobileOffset: { bottom: wayBackAbovePhoneGuideBottom },
  };
}

export function useToasterOffset(
  wayBackBarVisible = false
): Pick<ComponentProps<typeof Toaster>, 'offset' | 'mobileOffset'> {
  const current = useGuideFootprint();
  return combineToasterOffset(current, wayBackBarVisible);
}
