import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TabContent } from './tab-content';

describe('TabContent', () => {
  it('holds a single list in one white block and leaves sections on the page', () => {
    render(
      <>
        <TabContent data-testid="sections">
          <p>Secțiuni</p>
        </TabContent>
        <TabContent data-testid="list" block>
          <p>Listă</p>
        </TabContent>
      </>
    );
    expect(screen.getByTestId('sections').querySelector('[data-slot="tab-block"]')).toBeNull();
    const block = screen.getByTestId('list').querySelector('[data-slot="tab-block"]');
    expect(block?.textContent).toBe('Listă');
    expect(block?.classList).toContain('bg-card');
  });
});
