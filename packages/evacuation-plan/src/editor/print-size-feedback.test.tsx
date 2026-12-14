// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { EvacuationPlanScene } from '../schema';
import { createStarterPlan } from '../templates';
import { EvacuationPlanEditor } from './EvacuationPlanEditor';
import { PrintPreview } from './PrintPreview';

afterEach(() => {
  cleanup();
});

function preview(plan: EvacuationPlanScene) {
  const noop = () => {};
  return render(
    <PrintPreview
      plan={plan}
      activePinId={null}
      onSelectPin={noop}
      onChangeLayout={noop}
      onChangeFormat={noop}
      onChangeBilingual={noop}
      onChangeInstructionStyle={noop}
    />
  );
}

function denseIsoLandscape() {
  const plan = createStarterPlan('birou_parter');
  Object.assign(plan.meta, { layout: 'iso_23601', paperFormat: 'A4_landscape' });
  return plan;
}

describe('print-size feedback in the editor', () => {
  it('warns in the print preview when the chosen format shrinks the legend signs', () => {
    preview(denseIsoLandscape());
    const strip = screen.getByTestId('evacuation-preview-print-warnings');
    expect(strip.textContent).toMatch(/legenda.*mm.*7 mm/);
    expect(strip.textContent).toMatch(/Alege A3/);
  });

  it('shows no print warning for a starter poster in its own format', () => {
    preview(createStarterPlan('birou_parter'));
    expect(screen.queryByTestId('evacuation-preview-print-warnings')).toBeNull();
  });

  it('keeps the plan checks summary from reporting a pass while legend signs are undersized', () => {
    render(<EvacuationPlanEditor value={denseIsoLandscape()} onChange={() => {}} />);
    const summaries = screen.getAllByTestId('evacuation-checks-summary');
    expect(summaries.some((s) => /necesită atenție/.test(s.textContent ?? ''))).toBe(true);
    expect(summaries.some((s) => /trece toate/.test(s.textContent ?? ''))).toBe(false);
  });
});
