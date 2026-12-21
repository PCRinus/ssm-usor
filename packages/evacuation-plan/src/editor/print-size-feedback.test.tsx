// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { evaluateComplianceChecks } from '../checks';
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

function mockCanvasRect(container: HTMLElement) {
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
  return svg;
}

function issueCountOf(plan: EvacuationPlanScene) {
  return [...evaluateComplianceChecks(plan), ...printSize.evaluatePrintSizeChecks(plan)].filter(
    (check) => check.level !== 'ok'
  ).length;
}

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

    const initialIssues = issueCountOf(plan);
    let latestPlan = plan;
    const onChangeSpy = vi.fn();
    const printSpy = vi.spyOn(printSize, 'evaluatePrintSizeChecks');
    const labelSpy = vi.spyOn(geometry, 'findPolygonLabelPoint');

    function Controlled() {
      const [current, setCurrent] = useState(plan);
      return (
        <EvacuationPlanEditor
          value={current}
          onChange={(next) => {
            latestPlan = next;
            onChangeSpy(next);
            setCurrent(next);
          }}
        />
      );
    }

    const { container } = render(<Controlled />);
    const svg = mockCanvasRect(container);

    fireEvent.click(screen.getByRole('button', { name: 'Restrânge panoul Detaliile planului' }));
    const rail = screen.getByTestId('evacuation-inspector-rail');
    expect(
      rail.querySelector(`button[aria-label="${initialIssues} verificări necesită atenție"]`)
    ).not.toBeNull();

    const symbol = plan.symbols[0]!;
    const targetSymbol = plan.symbols[1]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;
    const printCallsBeforeDrag = printSpy.mock.calls.length;
    const labelCallsBeforeDrag = labelSpy.mock.calls.length;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 20, clientY: symbol.y });
    fireEvent.pointerMove(svg, {
      button: 0,
      clientX: targetSymbol.x,
      clientY: targetSymbol.y,
    });

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(printSpy.mock.calls.length).toBe(printCallsBeforeDrag);
    expect(labelSpy.mock.calls.length).toBe(labelCallsBeforeDrag);

    fireEvent.pointerUp(svg, {
      button: 0,
      clientX: targetSymbol.x,
      clientY: targetSymbol.y,
    });

    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    expect(printSpy.mock.calls.length).toBeGreaterThan(printCallsBeforeDrag);
    expect(labelSpy.mock.calls.length).toBe(labelCallsBeforeDrag);

    const updatedIssues = issueCountOf(latestPlan);
    expect(updatedIssues).not.toBe(initialIssues);
    expect(
      screen
        .getByTestId('evacuation-inspector-rail')
        .querySelector(`button[aria-label="${updatedIssues} verificări necesită atenție"]`)
    ).not.toBeNull();
  });

  it('commits an active drag when switching to print preview mid-drag', () => {
    const plan = createStarterPlan('birou_parter');
    let latestPlan = plan;
    const onChangeSpy = vi.fn();

    function Controlled() {
      const [current, setCurrent] = useState(plan);
      return (
        <EvacuationPlanEditor
          value={current}
          onChange={(next) => {
            latestPlan = next;
            onChangeSpy(next);
            setCurrent(next);
          }}
        />
      );
    }

    const { container } = render(<Controlled />);
    const svg = mockCanvasRect(container);
    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });
    expect(onChangeSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: /Previzualizare tipar/ }));

    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    expect(latestPlan.symbols.find((s) => s.id === symbol.id)?.x).toBe(symbol.x + 60);
  });

  it('commits a pending drag when the editor unmounts mid-drag', () => {
    const plan = createStarterPlan('birou_parter');
    const onChangeSpy = vi.fn();
    const { container, unmount } = render(
      <EvacuationPlanEditor value={plan} onChange={onChangeSpy} />
    );
    const svg = mockCanvasRect(container);
    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 40, clientY: symbol.y });
    expect(onChangeSpy).not.toHaveBeenCalled();

    unmount();

    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    const committed = onChangeSpy.mock.calls[0]![0] as EvacuationPlanScene;
    expect(committed.symbols.find((s) => s.id === symbol.id)?.x).toBe(symbol.x + 40);
  });

  it('settles an active drag before undo and preserves the dragged position for redo', () => {
    const plan = createStarterPlan('birou_parter');
    let latestPlan = plan;
    const onChangeSpy = vi.fn();

    function Controlled() {
      const [current, setCurrent] = useState(plan);
      return (
        <EvacuationPlanEditor
          value={current}
          onChange={(next) => {
            latestPlan = next;
            onChangeSpy(next);
            setCurrent(next);
          }}
        />
      );
    }

    const { container } = render(<Controlled />);
    const svg = mockCanvasRect(container);
    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });
    expect(onChangeSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('evacuation-mobile-undo'));
    expect(latestPlan.symbols.find((s) => s.id === symbol.id)?.x).toBe(symbol.x);

    fireEvent.pointerUp(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });
    expect(latestPlan.symbols.find((s) => s.id === symbol.id)?.x).toBe(symbol.x);

    fireEvent.click(screen.getByTestId('evacuation-mobile-redo'));
    expect(latestPlan.symbols.find((s) => s.id === symbol.id)?.x).toBe(symbol.x + 60);
  });

  it('clears drag state when applying a starter plan mid-drag so release cannot overwrite it', () => {
    const plan = createStarterPlan('birou_parter');
    let latestPlan = plan;

    function Controlled() {
      const [current, setCurrent] = useState(plan);
      return (
        <EvacuationPlanEditor
          value={current}
          onChange={(next) => {
            latestPlan = next;
            setCurrent(next);
          }}
        />
      );
    }

    const { container } = render(<Controlled />);
    const svg = mockCanvasRect(container);
    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });

    fireEvent.click(screen.getByTestId('evacuation-new-plan-button'));
    fireEvent.click(screen.getByTestId('evacuation-option-plan-gol'));
    fireEvent.click(screen.getByTestId('evacuation-new-plan-confirm'));

    expect(latestPlan.symbols).toHaveLength(0);

    fireEvent.pointerUp(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });
    expect(latestPlan.symbols).toHaveLength(0);
  });

  it('does not clobber an independent external value update arriving mid-drag', () => {
    const plan = createStarterPlan('birou_parter');
    const external = createStarterPlan('cafenea_comercial');
    const onChangeSpy = vi.fn();

    const { container, rerender } = render(
      <EvacuationPlanEditor value={plan} onChange={onChangeSpy} />
    );
    const svg = mockCanvasRect(container);
    const symbol = plan.symbols[0]!;
    const symbolEl = container.querySelector(`[data-el-type="symbol"][data-el-id="${symbol.id}"]`)!;

    fireEvent.pointerDown(symbolEl, { button: 0, clientX: symbol.x, clientY: symbol.y });
    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 60, clientY: symbol.y });
    expect(onChangeSpy).not.toHaveBeenCalled();

    rerender(<EvacuationPlanEditor value={external} onChange={onChangeSpy} />);

    fireEvent.pointerMove(svg, { button: 0, clientX: symbol.x + 80, clientY: symbol.y });
    fireEvent.pointerUp(svg, { button: 0, clientX: symbol.x + 80, clientY: symbol.y });

    expect(onChangeSpy).not.toHaveBeenCalled();
  });
});
