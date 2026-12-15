// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('checks only the selected poster when a single posting point will be exported', () => {
    const plan = createStarterPlan('birou_parter');
    Object.assign(plan.meta, { layout: 'pvc_insert', paperFormat: 'A4_landscape' });
    plan.postingPoints[1]!.facing = 90;
    render(<EvacuationPlanEditor value={plan} onChange={() => {}} maxPostingPointsForExport={1} />);
    const summary = () => screen.getByTestId('evacuation-checks-summary').textContent;
    expect(summary()).toMatch(/fără observații/);
    fireEvent.click(screen.getByRole('tab', { name: /Previzualizare tipar/ }));
    fireEvent.click(screen.getByTestId('evacuation-preview-pin-p2'));
    expect(summary()).toMatch(/necesită atenție/);
    fireEvent.click(screen.getByTestId('evacuation-preview-pin-p1'));
    expect(summary()).toMatch(/fără observații/);
  });

  it('keeps the plan checks summary from reporting a pass while legend signs are undersized', () => {
    render(<EvacuationPlanEditor value={denseIsoLandscape()} onChange={() => {}} />);
    const summaries = screen.getAllByTestId('evacuation-checks-summary');
    for (const summary of summaries) expect(summary.textContent).toMatch(/necesită atenție/);
  });
});
