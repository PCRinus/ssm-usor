import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import { Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SectionNav, SectionNavLink } from './section-nav';

// The routes here are not the app's, which the router's types are registered for.
type Loose = (props: Record<string, unknown>) => ReactNode;
const AnyTab = SectionNavLink as unknown as Loose;

function renderNavs() {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/a',
    component: () => (
      <>
        <SectionNav label="Secțiuni">
          <AnyTab to="/a" icon={Circle}>
            Detalii
          </AnyTab>
        </SectionNav>
        <SectionNav label="Interne" nested>
          <AnyTab to="/a" icon={Circle}>
            Date
          </AnyTab>
        </SectionNav>
      </>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  });
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SectionNav', () => {
  it('marks a strip stuck under the top bar, so it shades the rows beneath', async () => {
    const watched: Array<{ node: Element; report: IntersectionObserverCallback }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private report: IntersectionObserverCallback) {}
        observe(node: Element) {
          watched.push({ node, report: this.report });
        }
        disconnect() {}
      }
    );
    renderNavs();
    const folder = await screen.findByRole('navigation', { name: 'Secțiuni' });
    const tabs = screen.getByRole('navigation', { name: 'Interne' });
    expect(watched.map((entry) => entry.node)).toEqual([folder]);
    expect(folder.hasAttribute('data-stuck')).toBe(false);

    const report = (top: number, intersectionRatio: number) =>
      act(() =>
        watched[0]!.report(
          [{ intersectionRatio, boundingClientRect: { top } } as IntersectionObserverEntry],
          {} as IntersectionObserver
        )
      );
    report(64, 0.98);
    expect(folder.hasAttribute('data-stuck')).toBe(true);
    report(300, 1);
    expect(folder.hasAttribute('data-stuck')).toBe(false);
    expect(tabs.hasAttribute('data-stuck')).toBe(false);
  });
});
