// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { evacuationOpeningKinds, type EvacuationPlanScene, MAX_OCCUPANCY } from '../schema';
import { createStarterPlan } from '../templates';
import { EvacuationPlanEditor } from './EvacuationPlanEditor';
import { detectIsMac, formatShortcutTokens } from './types';

afterEach(() => {
  cleanup();
});

function ControlledEditor({
  initialPlan,
  onChangeSpy,
}: {
  initialPlan: EvacuationPlanScene;
  onChangeSpy?: (next: EvacuationPlanScene) => void;
}) {
  const [plan, setPlan] = useState(initialPlan);
  return (
    <EvacuationPlanEditor
      value={plan}
      onChange={(next) => {
        onChangeSpy?.(next);
        setPlan(next);
      }}
    />
  );
}

function mockSvgRect(svg: Element) {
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
}

describe('EvacuationPlanEditor interactions', () => {
  it('allows typing multi-digit numbers in Inspector width input without mid-typing clamping and bounds maxOccupancy', () => {
    const initial = createStarterPlan('birou_parter');
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );

    const occupancyInput = screen.getByLabelText('Capacitate maximă') as HTMLInputElement;
    fireEvent.focus(occupancyInput);
    fireEvent.change(occupancyInput, { target: { value: '999999' } });
    expect(occupancyInput.value).toBe('999999');
    fireEvent.blur(occupancyInput);
    expect(latest.plan.meta.maxOccupancy).toBe(MAX_OCCUPANCY);
    expect(occupancyInput.value).toBe(String(MAX_OCCUPANCY));

    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]');
    expect(roomEl).not.toBeNull();
    fireEvent.pointerDown(roomEl!, { button: 0, clientX: 150, clientY: 100 });
    fireEvent.pointerUp(roomEl!, { button: 0, clientX: 150, clientY: 100 });

    const widthInput = screen.getByLabelText('Lățime (px)') as HTMLInputElement;
    fireEvent.focus(widthInput);
    fireEvent.change(widthInput, { target: { value: '2' } });
    expect(widthInput.value).toBe('2');
    fireEvent.change(widthInput, { target: { value: '20' } });
    expect(widthInput.value).toBe('20');
    fireEvent.change(widthInput, { target: { value: '200' } });
    expect(widthInput.value).toBe('200');
    fireEvent.blur(widthInput);

    expect(latest.plan.rooms.find((r) => r.id === 'r1')?.w).toBe(200);
    expect(widthInput.value).toBe('200');
  });

  it('cancels a half-drawn route on Escape and clears it when switching tools', () => {
    const initial = createStarterPlan('plan_gol');
    const { container } = render(<ControlledEditor initialPlan={initial} />);
    const svg = container.querySelector('svg.evp-canvas-svg');
    expect(svg).not.toBeNull();
    mockSvgRect(svg!);

    const routeBtn = screen.getByRole('button', { name: /Traseu verde/i });
    fireEvent.click(routeBtn);

    fireEvent.pointerDown(svg!, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(svg!, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(svg!, { button: 0, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(svg!, { button: 0, clientX: 200, clientY: 100 });

    expect(screen.queryByRole('button', { name: /Finalizează traseul/i })).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /Finalizează traseul/i })).toBeNull();

    fireEvent.click(routeBtn);
    expect(screen.queryByRole('button', { name: /Finalizează traseul/i })).toBeNull();

    fireEvent.pointerDown(svg!, { button: 0, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(svg!, { button: 0, clientX: 120, clientY: 120 });
    fireEvent.pointerDown(svg!, { button: 0, clientX: 220, clientY: 120 });
    fireEvent.pointerUp(svg!, { button: 0, clientX: 220, clientY: 120 });
    expect(screen.queryByRole('button', { name: /Finalizează traseul/i })).not.toBeNull();

    const selectBtn = screen.getByRole('button', { name: /Selectează/i });
    fireEvent.click(selectBtn);
    fireEvent.click(routeBtn);
    expect(screen.queryByRole('button', { name: /Finalizează traseul/i })).toBeNull();
  });

  it('keeps the whole dry riser plate on the canvas when placing and dragging it', () => {
    const onChangeSpy = vi.fn();
    const { container } = render(
      <ControlledEditor initialPlan={createStarterPlan('plan_gol')} onChangeSpy={onChangeSpy} />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);
    fireEvent.click(screen.getByTitle('Racord coloană uscată'));
    fireEvent.pointerDown(svg, { button: 0, clientX: 855, clientY: 200 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 855, clientY: 200 });
    expect(onChangeSpy.mock.lastCall?.[0].symbols[0].x).toBe(820);
    const symbol = container.querySelector('[data-el-type="symbol"]')!;
    fireEvent.pointerDown(symbol, { button: 0, clientX: 820, clientY: 200 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 5, clientY: 200 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 5, clientY: 200 });
    expect(onChangeSpy.mock.lastCall?.[0].symbols[0].x).toBe(40);
  });

  it('does not move off-grid elements or pollute undo history on a click with slight pointer jitter', () => {
    const initial = createStarterPlan('plan_gol');
    initial.symbols.push({ id: 's_off', x: 133, y: 147, kind: 'extinguisher', label: 'P6' });
    const onChangeSpy = vi.fn();
    const { container } = render(
      <ControlledEditor initialPlan={initial} onChangeSpy={onChangeSpy} />
    );

    const svg = container.querySelector('svg.evp-canvas-svg');
    expect(svg).not.toBeNull();
    mockSvgRect(svg!);

    const symEl = container.querySelector('[data-el-type="symbol"][data-el-id="s_off"]');
    expect(symEl).not.toBeNull();

    fireEvent.pointerDown(symEl!, { button: 0, clientX: 133, clientY: 147 });
    fireEvent.pointerMove(svg!, { button: 0, clientX: 135, clientY: 148 });
    fireEvent.pointerUp(svg!, { button: 0, clientX: 135, clientY: 148 });

    expect(onChangeSpy).not.toHaveBeenCalled();
    const undoBtn = screen.getAllByRole('button', { name: /Anulează/i })[0]! as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
  });

  it('records text edits in undo history, clears redo on new text edits, and avoids StrictMode double-firing', () => {
    const initial = createStarterPlan('birou_parter');
    const initialCompany = initial.meta.companyName;
    const changes: EvacuationPlanScene[] = [];

    const { container } = render(
      <StrictMode>
        <ControlledEditor
          initialPlan={initial}
          onChangeSpy={(next) => {
            changes.push(next);
          }}
        />
      </StrictMode>
    );

    const pinEl = container.querySelector('[data-el-type="pin"][data-el-id="p1"]');
    expect(pinEl).not.toBeNull();
    fireEvent.pointerDown(pinEl!, { button: 0, clientX: 260, clientY: 400 });
    fireEvent.pointerUp(pinEl!, { button: 0, clientX: 260, clientY: 400 });
    fireEvent.keyDown(window, { key: 'r' });
    expect(changes[changes.length - 1]?.postingPoints.find((p) => p.id === 'p1')?.facing).toBe(90);

    fireEvent.click(screen.getByRole('button', { name: /Închide/i }));
    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    fireEvent.change(companyInput, { target: { value: 'S.C. TEST NOU S.R.L.' } });
    expect(companyInput.value).toBe('S.C. TEST NOU S.R.L.');

    const undoBtn = screen.getAllByRole('button', { name: /Anulează/i })[0]! as HTMLButtonElement;
    const redoBtn = screen.getAllByRole('button', { name: /Refă/i })[0]! as HTMLButtonElement;
    const countBeforeUndo = changes.length;

    fireEvent.click(undoBtn);
    expect(changes.length).toBe(countBeforeUndo + 1);
    expect(changes[changes.length - 1]?.meta.companyName).toBe(initialCompany);
    expect(changes[changes.length - 1]?.postingPoints.find((p) => p.id === 'p1')?.facing).toBe(90);
    expect(redoBtn.disabled).toBe(false);

    fireEvent.change(companyInput, { target: { value: 'S.C. ALT NUME S.R.L.' } });
    expect(redoBtn.disabled).toBe(true);
    expect(changes[changes.length - 1]?.meta.companyName).toBe('S.C. ALT NUME S.R.L.');
  });

  it('does not rotate selection on Cmd+R or Ctrl+R, only on bare R', () => {
    const initial = createStarterPlan('birou_parter');
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );

    const pinEl = container.querySelector('[data-el-type="pin"][data-el-id="p1"]');
    expect(pinEl).not.toBeNull();
    fireEvent.pointerDown(pinEl!, { button: 0, clientX: 260, clientY: 400 });
    fireEvent.pointerUp(pinEl!, { button: 0, clientX: 260, clientY: 400 });

    fireEvent.keyDown(window, { key: 'r', metaKey: true });
    expect(latest.plan.postingPoints.find((p) => p.id === 'p1')?.facing).toBe(0);

    fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
    expect(latest.plan.postingPoints.find((p) => p.id === 'p1')?.facing).toBe(0);

    fireEvent.keyDown(window, { key: 'r' });
    expect(latest.plan.postingPoints.find((p) => p.id === 'p1')?.facing).toBe(90);
  });

  it('commits once on Enter, cancels on Escape, and commits before switching panels on canvas click', () => {
    const initial = createStarterPlan('birou_parter');
    const startingOccupancy = initial.meta.maxOccupancy;
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );

    const occupancyInput = screen.getByLabelText('Capacitate maximă') as HTMLInputElement;
    occupancyInput.focus();
    fireEvent.focus(occupancyInput);
    fireEvent.change(occupancyInput, { target: { value: '55' } });
    fireEvent.keyDown(occupancyInput, { key: 'Enter' });
    expect(latest.plan.meta.maxOccupancy).toBe(55);

    const undoBtn = screen.getAllByRole('button', { name: /Anulează/i })[0]!;
    fireEvent.click(undoBtn);
    expect(latest.plan.meta.maxOccupancy).toBe(startingOccupancy);

    occupancyInput.focus();
    fireEvent.focus(occupancyInput);
    fireEvent.change(occupancyInput, { target: { value: '777' } });
    fireEvent.keyDown(occupancyInput, { key: 'Escape' });
    expect(latest.plan.meta.maxOccupancy).toBe(startingOccupancy);
    expect(occupancyInput.value).toBe(String(startingOccupancy));

    occupancyInput.focus();
    fireEvent.focus(occupancyInput);
    fireEvent.change(occupancyInput, { target: { value: '88' } });
    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]');
    expect(roomEl).not.toBeNull();
    fireEvent.pointerDown(roomEl!, { button: 0, clientX: 150, clientY: 100 });
    fireEvent.pointerUp(roomEl!, { button: 0, clientX: 150, clientY: 100 });
    expect(latest.plan.meta.maxOccupancy).toBe(88);
  });

  it('shows Plan nou amber warning, replaces plan with selected template, and recovers full prior plan on Undo', () => {
    const initial = createStarterPlan('birou_parter');
    initial.meta.companyName = 'S.C. PLANUL MEU VECHI S.R.L.';
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );

    fireEvent.click(screen.getByTestId('evacuation-new-plan-button'));
    expect(screen.getByTestId('evacuation-new-plan-dialog')).toBeTruthy();
    expect(screen.getByTestId('evacuation-new-plan-warning').textContent).toContain(
      'Schița de acum se înlocuiește'
    );

    fireEvent.click(screen.getByTestId('evacuation-option-cafenea_comercial'));
    const confirmBtn = screen.getByTestId('evacuation-new-plan-confirm');
    expect(confirmBtn.textContent).toContain('Înlocuiește cu exemplul Cafenea');

    fireEvent.click(confirmBtn);
    expect(latest.plan.meta.companyName).toBe('S.C. BOABE PRĂJITE S.R.L.');

    fireEvent.click(screen.getByTestId('evacuation-mobile-undo'));
    expect(latest.plan.meta.companyName).toBe('S.C. PLANUL MEU VECHI S.R.L.');

    fireEvent.click(screen.getByTestId('evacuation-mobile-redo'));
    expect(latest.plan.meta.companyName).toBe('S.C. BOABE PRĂJITE S.R.L.');
  });

  it('renders draggable endpoint resize handles for all 7 opening kinds and free walls and commits 1 Undo snapshot', () => {
    const initial = createStarterPlan('plan_gol');
    evacuationOpeningKinds.forEach((kind, idx) => {
      initial.openings.push({
        id: `op_${kind}`,
        x: 200,
        y: 120 + idx * 50,
        angle: 0,
        width: 60,
        kind,
        isExit: false,
      });
    });
    initial.walls.push({ id: 'w1', x1: 120, y1: 500, x2: 240, y2: 500, thickness: 4 });

    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    for (const kind of evacuationOpeningKinds) {
      const opEl = container.querySelector(`[data-el-type="opening"][data-el-id="op_${kind}"]`)!;
      fireEvent.pointerDown(opEl, { button: 0, clientX: 200, clientY: 120 });
      fireEvent.pointerUp(opEl, { button: 0, clientX: 200, clientY: 120 });
      expect(container.querySelector(`[data-opening-end="op_${kind}:start"]`)).not.toBeNull();
      expect(container.querySelector(`[data-opening-end="op_${kind}:end"]`)).not.toBeNull();
    }

    const windowEl = container.querySelector('[data-el-type="opening"][data-el-id="op_window"]')!;
    fireEvent.pointerDown(windowEl, { button: 0, clientX: 200, clientY: 370 });
    fireEvent.pointerUp(windowEl, { button: 0, clientX: 200, clientY: 370 });
    const endHandle = container.querySelector('[data-opening-end="op_window:end"]')!;
    fireEvent.pointerDown(endHandle, { button: 0, clientX: 230, clientY: 370 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 290, clientY: 370 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 290, clientY: 370 });

    const resizedWindow = latest.plan.openings.find((o) => o.id === 'op_window')!;
    expect(resizedWindow.width).toBe(120);
    expect(resizedWindow.x - resizedWindow.width / 2).toBe(170);

    fireEvent.click(screen.getAllByRole('button', { name: /Anulează/i })[0]!);
    expect(latest.plan.openings.find((o) => o.id === 'op_window')?.width).toBe(60);

    const wallEl = container.querySelector('[data-el-type="wall"][data-el-id="w1"]')!;
    fireEvent.pointerDown(wallEl, { button: 0, clientX: 180, clientY: 500 });
    fireEvent.pointerUp(wallEl, { button: 0, clientX: 180, clientY: 500 });
    expect(container.querySelector('[data-wall-end="w1:1"]')).not.toBeNull();
    expect(container.querySelector('[data-wall-end="w1:2"]')).not.toBeNull();
  });

  it('associates the plan details labels with the controls in the open drawer', () => {
    render(<ControlledEditor initialPlan={createStarterPlan('birou_parter')} />);

    fireEvent.click(screen.getByTestId('evacuation-mobile-details-btn'));
    const drawer = screen.getByTestId('evacuation-mobile-details-sheet');
    expect(drawer.contains(screen.getByLabelText('Capacitate maximă'))).toBe(true);
  });

  it.each(['elements', 'details'])(
    'closes the %s drawer when the side panels fit and keeps edits',
    (sheet) => {
      const wide = Object.assign(new EventTarget(), { matches: false });
      vi.stubGlobal('matchMedia', (query: string) =>
        query === '(width >= 80rem)' ? wide : Object.assign(new EventTarget(), { matches: false })
      );
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
      const resize = (matches: boolean) => {
        wide.matches = matches;
        act(() => {
          wide.dispatchEvent(new Event('change'));
        });
      };
      render(<ControlledEditor initialPlan={createStarterPlan('birou_parter')} />);
      fireEvent.click(screen.getByTestId(`evacuation-mobile-${sheet}-btn`));
      expect(screen.getByRole('dialog')).toBeTruthy();
      if (sheet === 'details') {
        const field = screen.getByLabelText('Capacitate maximă');
        fireEvent.focus(field);
        fireEvent.change(field, { target: { value: '254' } });
      }

      resize(true);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByTestId('evacuation-inspector-panel')).toBeTruthy();
      expect(screen.getByTestId('evacuation-palette-panel')).toBeTruthy();
      if (sheet === 'details') {
        expect(screen.getByLabelText<HTMLInputElement>('Capacitate maximă').value).toBe('254');
      }
      resize(false);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  );

  it('offers drawing tools only in edit mode and keeps details available in print preview', () => {
    render(<ControlledEditor initialPlan={createStarterPlan('birou_parter')} />);
    fireEvent.click(screen.getByRole('tab', { name: /Tipar/ }));
    expect(screen.queryByTestId('evacuation-mobile-elements-btn')).toBeNull();
    expect(screen.getByTestId('evacuation-mobile-details-btn')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Editare/ }));
    expect(screen.getByTestId('evacuation-mobile-elements-btn')).toBeTruthy();
  });

  it('collapses and expands left and right desktop rails and formats OS-aware shortcuts', () => {
    expect(detectIsMac({ userAgentData: { platform: 'macOS' } })).toBe(true);
    expect(detectIsMac({ userAgentData: { platform: 'Windows' } })).toBe(false);
    expect(detectIsMac({ platform: 'Linux x86_64' })).toBe(false);

    expect(formatShortcutTokens(true)).toMatchObject({
      undo: '⌘Z',
      redo: '⇧⌘Z',
      duplicate: '⌘D',
      wheelZoom: '⌘+rotiță',
    });
    expect(formatShortcutTokens(false)).toMatchObject({
      undo: 'Ctrl+Z',
      redo: 'Ctrl+Shift+Z',
      duplicate: 'Ctrl+D',
      wheelZoom: 'Ctrl+rotiță',
    });

    render(<ControlledEditor initialPlan={createStarterPlan('birou_parter')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Restrânge panoul Elemente' }));
    expect(screen.getByTestId('evacuation-palette-rail')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Extinde panoul Elemente' }));
    expect(screen.getByTestId('evacuation-palette-panel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Restrânge panoul Detaliile planului' }));
    expect(screen.getByTestId('evacuation-inspector-rail')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Extinde panoul Detaliile planului' }));
    expect(screen.getByTestId('evacuation-inspector-panel')).toBeTruthy();
  });

  it('maps pointer coordinates accurately when the SVG is letterboxed on short viewports', () => {
    const initial = createStarterPlan('plan_gol');
    initial.openings.push({
      id: 'op_window',
      x: 200,
      y: 200,
      angle: 0,
      width: 60,
      kind: 'window',
      isExit: false,
    });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    // Stage 898x450: 860/560 content scales to 691.07x450 centered with 103.46px horizontal letterbox.
    Object.defineProperty(svg, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: 898,
        height: 450,
        right: 898,
        bottom: 450,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    const scale = 450 / 560;
    const offsetX = (898 - 860 * scale) / 2;
    const toClient = (x: number, y: number) => ({
      clientX: offsetX + x * scale,
      clientY: y * scale,
    });

    const windowEl = container.querySelector('[data-el-type="opening"][data-el-id="op_window"]')!;
    fireEvent.pointerDown(windowEl, { button: 0, ...toClient(200, 200) });
    fireEvent.pointerUp(windowEl, { button: 0, ...toClient(200, 200) });

    const endHandle = container.querySelector('[data-opening-end="op_window:end"]')!;
    fireEvent.pointerDown(endHandle, { button: 0, ...toClient(230, 200) });
    fireEvent.pointerMove(svg, { button: 0, ...toClient(290, 200) });
    fireEvent.pointerUp(svg, { button: 0, ...toClient(290, 200) });

    expect(latest.plan.openings.find((o) => o.id === 'op_window')?.width).toBe(120);
  });

  it('keeps Start dialog open when pressing Enter on "Alege poza releveului" and fires onStartDialogDismiss once', () => {
    const dismissSpy = vi.fn();
    const initial = createStarterPlan('birou_parter');
    render(
      <EvacuationPlanEditor
        value={initial}
        onChange={() => {}}
        showStartDialogOnMount
        onStartDialogDismiss={dismissSpy}
      />
    );

    const uploadBtn = screen.getByRole('button', { name: /Alege poza releveului/i });
    fireEvent.keyDown(uploadBtn, { key: 'Enter' });
    expect(screen.getByTestId('evacuation-start-dialog')).toBeTruthy();
    expect(dismissSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('evacuation-option-cafenea_comercial'));
    expect(dismissSpy).toHaveBeenCalledTimes(1);
  });

  it('crops a selected releveu inside Plan nou, updates CTA to "Pornește din releveu", and lets Palette re-crop it', async () => {
    const initial = createStarterPlan('birou_parter');
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );

    const fakeDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
    const originalFileReader = globalThis.FileReader;
    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.result = fakeDataUrl;
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    try {
      fireEvent.click(screen.getByTestId('evacuation-new-plan-button'));
      const dialog = screen.getByTestId('evacuation-new-plan-dialog');
      const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['x'], 'releveu.jpg', { type: 'image/jpeg' });

      fireEvent.change(fileInput, { target: { files: [file] } });

      expect(screen.getByTestId('evacuation-trace-crop-workspace')).toBeTruthy();
      const nwHandle = screen.getByRole('button', {
        name: /Colțul din stânga sus al cadrului de decupare/i,
      });
      fireEvent.keyDown(nwHandle, { key: 'ArrowRight' });
      fireEvent.click(screen.getByTestId('evacuation-crop-reset'));
      fireEvent.click(screen.getByTestId('evacuation-crop-confirm'));

      const confirmBtn = await screen.findByTestId('evacuation-new-plan-confirm');
      expect(confirmBtn.textContent).toBe('Pornește din releveu');
      expect(screen.getByTestId('evacuation-recrop-trace-button')).toBeTruthy();

      fireEvent.click(confirmBtn);
      expect(latest.plan.rooms).toHaveLength(0);
      expect(container.querySelector('svg.evp-canvas-svg image')?.getAttribute('href')).toBe(
        fakeDataUrl
      );

      fireEvent.click(screen.getByTestId('evacuation-palette-crop-trace'));
      expect(screen.getByTestId('evacuation-trace-crop-dialog')).toBeTruthy();
    } finally {
      vi.stubGlobal('FileReader', originalFileReader);
    }
  });

  it('draws an angled free wall, snaps a door to its exact angle, and adjusts angles from Inspector and Shift+R', () => {
    const initial = createStarterPlan('plan_gol');
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    fireEvent.click(screen.getByRole('button', { name: /Perete liber/i }));
    fireEvent.pointerDown(svg, { button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 300, clientY: 300 });

    expect(latest.plan.walls).toHaveLength(1);
    const wall = latest.plan.walls[0]!;
    expect(Math.round((Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1) * 180) / Math.PI)).toBe(45);

    fireEvent.click(screen.getByRole('button', { name: '+5°' }));
    const rotatedWall = latest.plan.walls[0]!;
    expect(
      Math.round(
        (Math.atan2(rotatedWall.y2 - rotatedWall.y1, rotatedWall.x2 - rotatedWall.x1) * 180) /
          Math.PI
      )
    ).toBe(50);

    fireEvent.click(screen.getByRole('button', { name: /Ușă simplă/i }));
    const midX = (rotatedWall.x1 + rotatedWall.x2) / 2;
    const midY = (rotatedWall.y1 + rotatedWall.y2) / 2;
    fireEvent.pointerDown(svg, { button: 0, clientX: midX + 2, clientY: midY - 2 });
    fireEvent.pointerUp(svg, { button: 0, clientX: midX + 2, clientY: midY - 2 });

    expect(latest.plan.openings).toHaveLength(1);
    expect(latest.plan.openings[0]!.angle).toBeCloseTo(50, 0);

    fireEvent.keyDown(window, { key: 'r', shiftKey: true });
    expect(latest.plan.openings[0]!.angle).toBeCloseTo(55, 0);

    fireEvent.click(screen.getByRole('button', { name: /Perete liber/i }));
    fireEvent.pointerDown(svg, { button: 0, clientX: 400, clientY: 200 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 402, clientY: 201 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 402, clientY: 201 });
    expect(latest.plan.walls).toHaveLength(2);
    const clickedWall = latest.plan.walls[1]!;
    expect(Math.hypot(clickedWall.x2 - clickedWall.x1, clickedWall.y2 - clickedWall.y1)).toBe(120);
  });

  it('rotates a room via the rotate handle, keeps symbols upright, and draws diagonal routes with Shift', () => {
    const initial = createStarterPlan('plan_gol');
    initial.rooms.push({
      id: 'r1',
      x: 200,
      y: 160,
      w: 160,
      h: 100,
      label: 'Birou',
      kind: 'office',
    });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]')!;
    fireEvent.pointerDown(roomEl, { button: 0, clientX: 280, clientY: 210 });
    fireEvent.pointerUp(roomEl, { button: 0, clientX: 280, clientY: 210 });

    const rotateHandle = container.querySelector('[data-rotate-box="room:r1"]')!;
    expect(rotateHandle).not.toBeNull();
    fireEvent.pointerDown(rotateHandle, { button: 0, clientX: 280, clientY: 138 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 350, clientY: 140 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 350, clientY: 140 });
    expect(latest.plan.rooms[0]!.rotation).toBe(45);

    fireEvent.click(screen.getByRole('button', { name: /Traseu verde/i }));
    fireEvent.pointerDown(svg, { button: 0, clientX: 100, clientY: 100, shiftKey: true });
    fireEvent.pointerMove(svg, { button: 0, clientX: 240, clientY: 200, shiftKey: true });
    fireEvent.pointerUp(svg, { button: 0, clientX: 240, clientY: 200, shiftKey: true });
    expect(latest.plan.routes).toHaveLength(1);
    expect(latest.plan.routes[0]!.points).toEqual([
      { x: 100, y: 100 },
      { x: 240, y: 200 },
    ]);
  });

  it('converts a room to a trapezoid, adds/removes vertices, nudges, and reverts to rectangle', () => {
    const initial = createStarterPlan('plan_gol');
    initial.rooms.push({
      id: 'r1',
      x: 160,
      y: 140,
      w: 200,
      h: 120,
      label: 'Birou',
      kind: 'office',
    });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]')!;
    fireEvent.pointerDown(roomEl, { button: 0, clientX: 240, clientY: 200 });
    fireEvent.pointerUp(roomEl, { button: 0, clientX: 240, clientY: 200 });

    fireEvent.click(screen.getByRole('button', { name: 'Trapez' }));
    expect(latest.plan.rooms[0]!.points).toHaveLength(4);
    expect(container.querySelectorAll('[data-room-pt]')).toHaveLength(4);

    const midHandle = container.querySelector('[data-room-mid="r1:0"]')!;
    expect(midHandle).not.toBeNull();
    fireEvent.pointerDown(midHandle, { button: 0, clientX: 260, clientY: 140 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 260, clientY: 140 });
    expect(latest.plan.rooms[0]!.points).toHaveLength(5);

    const ptHandle = container.querySelector('[data-room-pt="r1:1"]')!;
    fireEvent.doubleClick(ptHandle);
    expect(latest.plan.rooms[0]!.points).toHaveLength(4);

    const beforeX = latest.plan.rooms[0]!.points![0]!.x;
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(latest.plan.rooms[0]!.points![0]!.x).toBe(beforeX + 20);

    fireEvent.click(screen.getByRole('button', { name: 'Revino la dreptunghi' }));
    expect(latest.plan.rooms[0]!.points).toBeUndefined();
  });

  it('flips a polygon room horizontally and vertically and deletes route vertices on double-click', () => {
    const initial = createStarterPlan('plan_gol');
    initial.rooms.push({
      id: 'r1',
      x: 160,
      y: 140,
      w: 200,
      h: 120,
      label: 'Hol L',
      kind: 'hallway',
    });
    initial.routes.push({
      id: 'rt1',
      kind: 'primary',
      points: [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 200 },
      ],
    });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]')!;
    fireEvent.pointerDown(roomEl, { button: 0, clientX: 200, clientY: 220 });
    fireEvent.pointerUp(roomEl, { button: 0, clientX: 200, clientY: 220 });

    fireEvent.click(screen.getByRole('button', { name: 'Formă L' }));
    const originalPts = latest.plan.rooms[0]!.points!.map((p) => ({ ...p }));
    expect(originalPts).toHaveLength(6);
    expect(originalPts.some((p) => p.x === 160 && p.y === 140)).toBe(true);
    expect(originalPts.some((p) => p.x === 360 && p.y === 140)).toBe(false);

    fireEvent.click(screen.getByTestId('evp-room-flip-h'));
    const flippedH = latest.plan.rooms[0]!.points!;
    expect(flippedH.some((p) => p.x === 360 && p.y === 140)).toBe(true);
    expect(flippedH.some((p) => p.x === 160 && p.y === 140)).toBe(false);

    fireEvent.click(screen.getByTestId('evp-room-flip-v'));
    const flippedHV = latest.plan.rooms[0]!.points!;
    expect(flippedHV.some((p) => p.x === 360 && p.y === 260)).toBe(true);
    expect(flippedHV.some((p) => p.x === 160 && p.y === 260)).toBe(false);

    const routeEl = container.querySelector('[data-el-type="route"][data-el-id="rt1"]')!;
    fireEvent.pointerDown(routeEl, { button: 0, clientX: 150, clientY: 100 });
    fireEvent.pointerUp(routeEl, { button: 0, clientX: 150, clientY: 100 });

    const routePt1 = container.querySelector('[data-route-pt="rt1:1"]')!;
    expect(routePt1).not.toBeNull();
    fireEvent.doubleClick(routePt1);
    expect(latest.plan.routes[0]!.points).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 200 },
    ]);

    const routePt0 = container.querySelector('[data-route-pt="rt1:0"]')!;
    fireEvent.doubleClick(routePt0);
    expect(latest.plan.routes[0]!.points).toHaveLength(2);
    expect(screen.getByText('Un traseu necesită cel puțin 2 puncte')).toBeTruthy();
  });

  it('supports marquee selection, Shift+click multi-select, group drag, nudge, duplicate, select-all, and undo', () => {
    const initial = createStarterPlan('plan_gol');
    initial.rooms.push({
      id: 'r1',
      x: 100,
      y: 100,
      w: 140,
      h: 100,
      label: 'Birou 1',
      kind: 'office',
    });
    initial.openings.push({
      id: 'd1',
      x: 240,
      y: 140,
      angle: 90,
      width: 48,
      kind: 'single',
      isExit: false,
    });
    initial.symbols.push({
      id: 's1',
      x: 160,
      y: 140,
      kind: 'extinguisher',
      label: 'P6',
    });
    initial.symbols.push({
      id: 's_far',
      x: 700,
      y: 420,
      kind: 'first_aid',
      label: 'Trusă',
    });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    fireEvent.pointerDown(svg, { button: 0, clientX: 60, clientY: 60 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 280, clientY: 230 });
    expect(screen.getByTestId('evacuation-marquee-rect')).toBeTruthy();
    fireEvent.pointerUp(svg, { button: 0, clientX: 280, clientY: 230 });

    expect(screen.queryByTestId('evacuation-marquee-rect')).toBeNull();
    expect(screen.getByTestId('evacuation-multi-select-bounds')).toBeTruthy();
    expect(screen.getByTestId('evacuation-multi-select-panel')).toBeTruthy();
    expect(screen.getByText('3 elemente selectate')).toBeTruthy();

    const roomEl = container.querySelector('[data-el-type="room"][data-el-id="r1"]')!;
    fireEvent.pointerDown(roomEl, { button: 0, clientX: 140, clientY: 140 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 180, clientY: 160 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 180, clientY: 160 });

    expect(latest.plan.rooms[0]!.x).toBe(140);
    expect(latest.plan.rooms[0]!.y).toBe(120);
    expect(latest.plan.openings[0]!.x).toBe(280);
    expect(latest.plan.openings[0]!.y).toBe(160);
    expect(latest.plan.symbols[0]!.x).toBe(200);
    expect(latest.plan.symbols[0]!.y).toBe(160);
    expect(latest.plan.symbols[1]!.x).toBe(700);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(latest.plan.rooms[0]!.x).toBe(160);
    expect(latest.plan.openings[0]!.x).toBe(300);

    fireEvent.click(screen.getByTestId('evp-multi-duplicate'));
    expect(latest.plan.rooms).toHaveLength(2);
    expect(latest.plan.openings).toHaveLength(2);
    expect(latest.plan.symbols).toHaveLength(3);

    fireEvent.click(screen.getByTestId('evp-multi-delete'));
    expect(latest.plan.rooms).toHaveLength(1);
    expect(latest.plan.openings).toHaveLength(1);
    expect(latest.plan.symbols).toHaveLength(2);

    const farEl = container.querySelector('[data-el-type="symbol"][data-el-id="s_far"]')!;
    const roomElAfter = container.querySelector('[data-el-type="room"][data-el-id="r1"]')!;
    fireEvent.pointerDown(roomElAfter, { button: 0, clientX: 200, clientY: 150 });
    fireEvent.pointerUp(roomElAfter, { button: 0, clientX: 200, clientY: 150 });
    fireEvent.pointerDown(farEl, { button: 0, clientX: 700, clientY: 420, shiftKey: true });
    fireEvent.pointerUp(farEl, { button: 0, clientX: 700, clientY: 420, shiftKey: true });
    expect(screen.getByText('2 elemente selectate')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('evacuation-multi-select-panel')).toBeNull();

    fireEvent.keyDown(window, { key: 'a', ctrlKey: true, metaKey: true });
    expect(screen.getByTestId('evacuation-inspector-panel').textContent).toContain(
      '4 elemente selectate'
    );

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(latest.plan.rooms).toHaveLength(0);
    expect(latest.plan.openings).toHaveLength(0);
    expect(latest.plan.symbols).toHaveLength(0);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, metaKey: true });
    expect(latest.plan.rooms).toHaveLength(1);
    expect(latest.plan.openings).toHaveLength(1);
    expect(latest.plan.symbols).toHaveLength(2);
  });

  it('rotates walls, openings/windows, polygon rooms, labels, and posting points via rotation lollipops while keeping symbols upright', () => {
    const initial = createStarterPlan('plan_gol');
    initial.walls.push({ id: 'w1', x1: 200, y1: 200, x2: 320, y2: 200, thickness: 4 });
    initial.openings.push({
      id: 'd1',
      x: 400,
      y: 220,
      angle: 0,
      width: 60,
      kind: 'window',
      isExit: false,
    });
    initial.rooms.push({
      id: 'r_poly',
      x: 100,
      y: 300,
      w: 160,
      h: 100,
      points: [
        { x: 120, y: 300 },
        { x: 240, y: 300 },
        { x: 260, y: 400 },
        { x: 100, y: 400 },
      ],
      label: 'Trapez',
      kind: 'office',
    });
    initial.labels.push({ id: 'lb1', x: 520, y: 220, text: 'Stradă', size: 'md', kind: 'text' });
    initial.postingPoints.push({ id: 'p1', x: 640, y: 220, label: 'Afiș 1', facing: 0 });
    initial.symbols.push({ id: 's1', x: 720, y: 220, kind: 'extinguisher', label: 'P6' });

    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    const wallEl = container.querySelector('[data-el-type="wall"][data-el-id="w1"]')!;
    fireEvent.pointerDown(wallEl, { button: 0, clientX: 260, clientY: 200 });
    fireEvent.pointerUp(wallEl, { button: 0, clientX: 260, clientY: 200 });
    const wallLollipop = container.querySelector('[data-rotate-el="wall:w1"]')!;
    expect(wallLollipop).not.toBeNull();
    fireEvent.pointerDown(wallLollipop, { button: 0, clientX: 260, clientY: 174 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 300, clientY: 200 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 300, clientY: 200 });
    const wAfter = latest.plan.walls[0]!;
    expect(Math.round(Math.hypot(wAfter.x2 - wAfter.x1, wAfter.y2 - wAfter.y1))).toBe(120);
    expect(
      Math.round(
        ((Math.atan2(wAfter.y2 - wAfter.y1, wAfter.x2 - wAfter.x1) * 180) / Math.PI + 360) % 360
      )
    ).toBe(90);

    const winEl = container.querySelector('[data-el-type="opening"][data-el-id="d1"]')!;
    fireEvent.pointerDown(winEl, { button: 0, clientX: 400, clientY: 220 });
    fireEvent.pointerUp(winEl, { button: 0, clientX: 400, clientY: 220 });
    const winLollipop = container.querySelector('[data-rotate-el="opening:d1"]')!;
    expect(winLollipop).not.toBeNull();
    fireEvent.pointerDown(winLollipop, { button: 0, clientX: 400, clientY: 192 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 440, clientY: 180 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 440, clientY: 180 });
    expect(latest.plan.openings[0]!.angle).toBe(45);

    const polyEl = container.querySelector('[data-el-type="room"][data-el-id="r_poly"]')!;
    fireEvent.pointerDown(polyEl, { button: 0, clientX: 180, clientY: 350 });
    fireEvent.pointerUp(polyEl, { button: 0, clientX: 180, clientY: 350 });
    const polyLollipop = container.querySelector('[data-rotate-el="polygon_room:r_poly"]')!;
    expect(polyLollipop).not.toBeNull();
    const beforePts = latest.plan.rooms[0]!.points!.map((p) => ({ ...p }));
    fireEvent.pointerDown(polyLollipop, { button: 0, clientX: 180, clientY: 276 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 254, clientY: 350 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 254, clientY: 350 });
    expect(latest.plan.rooms[0]!.points).not.toEqual(beforePts);

    const lblEl = container.querySelector('[data-el-type="label"][data-el-id="lb1"]')!;
    fireEvent.pointerDown(lblEl, { button: 0, clientX: 520, clientY: 220 });
    fireEvent.pointerUp(lblEl, { button: 0, clientX: 520, clientY: 220 });
    const lblLollipop = container.querySelector('[data-rotate-el="label:lb1"]')!;
    expect(lblLollipop).not.toBeNull();
    fireEvent.pointerDown(lblLollipop, { button: 0, clientX: 520, clientY: 192 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 560, clientY: 220 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 560, clientY: 220 });
    expect(latest.plan.labels[0]!.rotation).toBe(90);

    const pinEl = container.querySelector('[data-el-type="pin"][data-el-id="p1"]')!;
    fireEvent.pointerDown(pinEl, { button: 0, clientX: 640, clientY: 220 });
    fireEvent.pointerUp(pinEl, { button: 0, clientX: 640, clientY: 220 });
    const pinLollipop = container.querySelector('[data-rotate-el="pin:p1"]')!;
    expect(pinLollipop).not.toBeNull();
    fireEvent.pointerDown(pinLollipop, { button: 0, clientX: 640, clientY: 184 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 640, clientY: 260 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 640, clientY: 260 });
    expect(latest.plan.postingPoints[0]!.facing).toBe(180);

    const symEl = container.querySelector('[data-el-type="symbol"][data-el-id="s1"]')!;
    fireEvent.pointerDown(symEl, { button: 0, clientX: 720, clientY: 220 });
    fireEvent.pointerUp(symEl, { button: 0, clientX: 720, clientY: 220 });
    expect(container.querySelector('[data-rotate-el]')).toBeNull();
    expect(container.querySelector('[data-rotate-box]')).toBeNull();
  });

  it('places U-turn and straight stairs from Palette, toggles layout/flip in Inspector, and clears stair fields on kind change', () => {
    const initial = createStarterPlan('plan_gol');
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    fireEvent.click(screen.getByRole('button', { name: 'Scări în U' }));
    fireEvent.pointerDown(svg, { button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 200, clientY: 200 });
    expect(latest.plan.rooms).toHaveLength(1);
    expect(latest.plan.rooms[0]!.kind).toBe('stairs');
    expect(latest.plan.rooms[0]!.stairLayout).toBe('u_turn');

    fireEvent.click(screen.getByTestId('evp-stair-layout-single'));
    expect(latest.plan.rooms[0]!.stairLayout).toBe('single');

    fireEvent.click(screen.getByTestId('evp-stair-flip'));
    expect(latest.plan.rooms[0]!.stairFlip).toBe(true);

    fireEvent.change(screen.getByLabelText('Tip spațiu'), { target: { value: 'office' } });
    expect(latest.plan.rooms[0]!.kind).toBe('office');
    expect(latest.plan.rooms[0]!.stairLayout).toBeUndefined();
    expect(latest.plan.rooms[0]!.stairFlip).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Scări drepte' }));
    fireEvent.pointerDown(svg, { button: 0, clientX: 420, clientY: 200 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 420, clientY: 200 });
    expect(latest.plan.rooms).toHaveLength(2);
    expect(latest.plan.rooms[1]!.stairLayout).toBe('single');
    expect(latest.plan.rooms[1]!.w).toBe(100);
    expect(latest.plan.rooms[1]!.h).toBe(160);
  });

  it('toggles a pillar between square and round in Inspector, blocks rotation when round, and locks corner resize square', () => {
    const initial = createStarterPlan('plan_gol');
    initial.pillars.push({ id: 'pil1', x: 800, y: 200, w: 60, h: 20, rotation: 30 });
    const latest: { plan: EvacuationPlanScene } = { plan: initial };
    const { container } = render(
      <ControlledEditor
        initialPlan={initial}
        onChangeSpy={(next) => {
          latest.plan = next;
        }}
      />
    );
    const svg = container.querySelector('svg.evp-canvas-svg')!;
    mockSvgRect(svg);

    const pillarEl = container.querySelector('[data-el-type="pillar"][data-el-id="pil1"]')!;
    fireEvent.pointerDown(pillarEl, { button: 0, clientX: 820, clientY: 210 });
    fireEvent.pointerUp(pillarEl, { button: 0, clientX: 820, clientY: 210 });
    expect(container.querySelector('[data-rotate-box="pillar:pil1"]')).not.toBeNull();

    fireEvent.click(screen.getByTestId('evp-pillar-shape-round'));
    expect(latest.plan.pillars[0]!.shape).toBe('round');
    expect(latest.plan.pillars[0]!.rotation).toBeUndefined();
    expect(latest.plan.pillars[0]!.w).toBe(60);
    expect(latest.plan.pillars[0]!.h).toBe(60);
    expect(latest.plan.pillars[0]!.x).toBe(780);
    expect(container.querySelector('[data-rotate-box="pillar:pil1"]')).toBeNull();
    expect(pillarEl.querySelector('circle')).not.toBeNull();
    expect(screen.getByLabelText('Diametru (px)')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(latest.plan.pillars[0]!.rotation).toBeUndefined();

    const nwHandle = container.querySelector('[data-resize-box="pillar:pil1"][data-corner="nw"]')!;
    fireEvent.pointerDown(nwHandle, { button: 0, clientX: 780, clientY: 200 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 740, clientY: 180 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 740, clientY: 180 });
    expect(latest.plan.pillars[0]!.w).toBe(latest.plan.pillars[0]!.h);
    expect(latest.plan.pillars[0]!.w).toBeGreaterThan(60);

    fireEvent.click(screen.getByTestId('evp-pillar-shape-rect'));
    expect(latest.plan.pillars[0]!.shape).toBeUndefined();
    expect(pillarEl.querySelector('rect')).not.toBeNull();
    expect(screen.getByLabelText('Lățime (px)')).toBeTruthy();
  });
});
