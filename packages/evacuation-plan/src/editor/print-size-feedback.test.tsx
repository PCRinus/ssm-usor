// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as geometry from '../geometry';
import * as printSize from '../print-size';
import type { EvacuationPlanScene } from '../schema';
import { createStarterPlan } from '../templates';
import { EvacuationPlanEditor } from './EvacuationPlanEditor';
import { PrintPreview } from './PrintPreview';

afterEach(() => {
  vi.restoreAllMocks();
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

  it('defers print-size checks and onChange during active drag and keeps collapsed rail issueCount accurate', () => {
    const plan = denseIsoLandscape();
    plan.rooms.push({
      id: 'poly_fixed',
      x: 560,
      y: 80,
      w: 120,
      h: 80,
      points: [
        { x: 560, y: 80 },
        { x: 680, y: 80 },
        { x: 660, y: 160 },
        { x: 560, y: 160 },
      ],
      label: 'Anexă',
      kind: 'office',
    });

    const onChangeSpy = vi.fn();
    const printSpy = vi.spyOn(printSize, 'evaluatePrintSizeChecks');
    const labelSpy = vi.spyOn(geometry, 'findPolygonLabelPoint');

    function Controlled() {
      const [current, setCurrent] = useState(plan);
      return (
        <EvacuationPlanEditor
          value={current}
          onChange={(next) => {
            onChangeSpy(next);
            setCurrent(next);
          }}
        />
      );
    }

    const { container } = render(<Controlled />);
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 860,
      bottom: 560,
      width: 860,
      height: 560,
      toJSON: () => ({}),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Restrânge panoul Detaliile planului' }));
    const rail = screen.getByTestId('evacuation-inspector-rail');
    expect(rail.querySelector('button[aria-label*="necesită atenție"]')).not.toBeNull();

    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;
    const printCallsBeforeDrag = printSpy.mock.calls.length;
    const labelCallsBeforeDrag = labelSpy.mock.calls.length;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 20, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 40, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(printSpy.mock.calls.length).toBe(printCallsBeforeDrag);
    expect(labelSpy.mock.calls.length).toBe(labelCallsBeforeDrag);

    fireEvent.pointerUp(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });

    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    expect(printSpy.mock.calls.length).toBeGreaterThan(printCallsBeforeDrag);
    expect(labelSpy.mock.calls.length).toBe(labelCallsBeforeDrag);
    expect(
      screen
        .getByTestId('evacuation-inspector-rail')
        .querySelector('button[aria-label*="necesită atenție"]')
    ).not.toBeNull();
  });
});
