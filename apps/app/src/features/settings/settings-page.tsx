import { type ReactNode, useLayoutEffect } from 'react';

import { phoneBleed } from '@/components/page-spacing';
import { SectionNav, SectionNavLink } from '@/components/section-nav';
import { TabContent } from '@/components/tab-content';

import { type SettingsSection, settingsSectionLink } from './settings-search';
import { settingsGroups, settingsSectionCopy } from './settings-sections';

export function SettingsPage({
  section,
  children,
}: {
  section: SettingsSection;
  children: ReactNode;
}) {
  // The links keep the scroll, for the window that opens over a page; here the page is replaced.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div data-testid="settings-page">
      <h1 className="mb-5 text-3xl font-semibold tracking-tight">Setări</h1>
      <SectionNav label="Secțiunile setărilor" className={phoneBleed}>
        {settingsGroups
          .flatMap((group) => group.sections)
          .map((key) => {
            const { label, icon } = settingsSectionCopy[key];
            return (
              <SectionNavLink
                key={key}
                {...settingsSectionLink(key)}
                data-testid="settings-section"
                aria-current={key === section ? 'page' : undefined}
                icon={icon}
              >
                {label}
              </SectionNavLink>
            );
          })}
      </SectionNav>
      <TabContent>{children}</TabContent>
    </div>
  );
}
