// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type EvacuationPlanScene, MAX_OCCUPANCY } from '../schema';
import { createStarterPlan } from '../templates';
import { EvacuationPlanEditor } from './EvacuationPlanEditor';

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

    const occupancyInput = screen.getByLabelText('Capacitate max. estimată') as HTMLInputElement;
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
    const undoBtn = screen.getByRole('button', { name: /Anulează/i }) as HTMLButtonElement;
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

    const undoBtn = screen.getByRole('button', { name: /Anulează/i }) as HTMLButtonElement;
    const redoBtn = screen.getByRole('button', { name: /Refă/i }) as HTMLButtonElement;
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

    const occupancyInput = screen.getByLabelText('Capacitate max. estimată') as HTMLInputElement;
    occupancyInput.focus();
    fireEvent.focus(occupancyInput);
    fireEvent.change(occupancyInput, { target: { value: '55' } });
    fireEvent.keyDown(occupancyInput, { key: 'Enter' });
    expect(latest.plan.meta.maxOccupancy).toBe(55);

    const undoBtn = screen.getByRole('button', { name: /Anulează/i });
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
});
