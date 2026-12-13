import {
  type GravityClass,
  gravityClasses,
  gravityConsequence,
  isUnacceptableRiskLevel,
  type ProbabilityClass,
  probabilityClasses,
  probabilityFrequency,
  riskLevel,
  type WorkSystemComponent,
  workSystemComponentLabels,
} from '@ssm-usor/contracts/risk-levels';

import { track } from '../../lib/analytics';
import { findFeedbackDialog, mountFreeToolFeedback } from '../../lib/free-tool-feedback';
import { renderComponentSharesChartSvg, renderFactorLevelsChartSvg } from './charts';
import { calculatorUi } from './copy';
import {
  copyTableToClipboard,
  downloadPngFromSvg,
  downloadSvg,
  slugifyFilenamePart,
} from './export';
import {
  type CalculatorFactor,
  type CalculatorState,
  computeSummary,
  createDemoState,
  createEmptyFactor,
  createFactorId,
  factorCode,
  factorCountLabel,
  formatRomanianDecimal,
  formatRomanianPercent,
  gridCellFactorCodes,
  isStarterExampleState,
  moveFactor,
  orderedComponents,
  shortGravityLabel,
  shortProbabilityLabel,
} from './model';
import { loadSavedState, saveState } from './storage';

const SVG_NS = 'http://www.w3.org/2000/svg';

function resizeTextarea(textarea: HTMLTextAreaElement): void {
  textarea.style.height = 'auto';
  if (textarea.scrollHeight > 0) {
    const borderY = Math.max(0, textarea.offsetHeight - textarea.clientHeight);
    textarea.style.height = `${textarea.scrollHeight + borderY}px`;
  }
}

function createDragGripIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');

  for (const [cx, cy] of [
    ['9', '6'],
    ['15', '6'],
    ['9', '12'],
    ['15', '12'],
    ['9', '18'],
    ['15', '18'],
  ] as const) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', cx);
    circle.setAttribute('cy', cy);
    circle.setAttribute('r', '1.75');
    svg.append(circle);
  }
  return svg;
}

function createActionIconSvg(
  kind: 'move-up' | 'move-down' | 'duplicate' | 'delete'
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (kind === 'move-up') {
    for (const d of ['M12 19V5', 'm5 12 7-7 7 7']) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
  } else if (kind === 'move-down') {
    for (const d of ['M12 5v14', 'm19 12-7 7-7-7']) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
  } else if (kind === 'duplicate') {
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '9');
    rect.setAttribute('y', '9');
    rect.setAttribute('width', '13');
    rect.setAttribute('height', '13');
    rect.setAttribute('rx', '2');
    rect.setAttribute('ry', '2');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
    svg.append(rect, path);
  } else {
    for (const d of [
      'M3 6h18',
      'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
      'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
    ]) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
  }
  return svg;
}

function buildComponentSelect(selected: WorkSystemComponent, rowCode: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'rc-select';
  select.setAttribute('aria-label', `${calculatorUi.tableHeaders.component} pentru ${rowCode}`);
  select.dataset.field = 'component';

  for (const component of orderedComponents) {
    const option = document.createElement('option');
    option.value = component;
    option.textContent = workSystemComponentLabels[component];
    option.selected = component === selected;
    select.append(option);
  }
  return select;
}

function buildGravitySelect(selected: GravityClass, rowCode: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'rc-select rc-select-class';
  select.setAttribute('aria-label', `${calculatorUi.tableHeaders.gravity} pentru ${rowCode}`);
  select.dataset.field = 'gravity';

  for (const g of gravityClasses) {
    const option = document.createElement('option');
    option.value = String(g);
    option.textContent = `${g}: ${shortGravityLabel(g)}`;
    option.selected = g === selected;
    select.append(option);
  }
  return select;
}

function buildProbabilitySelect(selected: ProbabilityClass, rowCode: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'rc-select rc-select-class';
  select.setAttribute('aria-label', `${calculatorUi.tableHeaders.probability} pentru ${rowCode}`);
  select.dataset.field = 'probability';

  for (const p of probabilityClasses) {
    const option = document.createElement('option');
    option.value = String(p);
    option.textContent = `${p}: ${shortProbabilityLabel(p)}`;
    option.selected = p === selected;
    select.append(option);
  }
  return select;
}

function createFactorRowElement(
  factor: CalculatorFactor,
  index: number,
  totalCount: number
): HTMLTableRowElement {
  const code = factorCode(index);
  const level = riskLevel(factor.gravityClass, factor.probabilityClass);
  const unacceptable = isUnacceptableRiskLevel(level);

  const tr = document.createElement('tr');
  tr.dataset.rowId = factor.id;
  tr.className = unacceptable ? 'rc-row is-unacceptable' : 'rc-row';

  const tdCode = document.createElement('td');
  tdCode.className = 'rc-col-code';
  tdCode.dataset.label = calculatorUi.tableHeaders.code;
  const codeCell = document.createElement('div');
  codeCell.className = 'rc-code-cell';
  const dragHandle = document.createElement('button');
  dragHandle.type = 'button';
  dragHandle.className = 'rc-drag-handle';
  dragHandle.dataset.dragHandle = '';
  dragHandle.disabled = totalCount < 2;
  dragHandle.title = calculatorUi.dragRowHandle;
  dragHandle.setAttribute(
    'aria-label',
    `${calculatorUi.dragRowHandle} ${code} (${calculatorUi.dragRowAriaHint})`
  );
  dragHandle.append(createDragGripIconSvg());
  const codeTag = document.createElement('span');
  codeTag.className = 'rc-code-tag';
  codeTag.dataset.codeCell = '';
  codeTag.textContent = code;
  codeCell.append(dragHandle, codeTag);
  tdCode.append(codeCell);

  const tdComponent = document.createElement('td');
  tdComponent.className = 'rc-col-component';
  tdComponent.dataset.label = calculatorUi.tableHeaders.component;
  const componentSelect = buildComponentSelect(factor.component, code);
  const componentPrint = document.createElement('span');
  componentPrint.className = 'rc-print-only';
  componentPrint.dataset.printComponent = '';
  componentPrint.textContent = workSystemComponentLabels[factor.component];
  tdComponent.append(componentSelect, componentPrint);

  const tdDescription = document.createElement('td');
  tdDescription.className = 'rc-col-desc';
  tdDescription.dataset.label = calculatorUi.tableHeaders.description;
  const descInput = document.createElement('textarea');
  descInput.rows = 1;
  descInput.className = 'rc-input rc-textarea';
  descInput.maxLength = 500;
  descInput.value = factor.description;
  descInput.placeholder = calculatorUi.descriptionPlaceholder;
  descInput.setAttribute('aria-label', `${calculatorUi.tableHeaders.description} pentru ${code}`);
  descInput.dataset.field = 'description';
  const descPrint = document.createElement('span');
  descPrint.className = 'rc-print-only';
  descPrint.dataset.printDescription = '';
  descPrint.textContent = factor.description.trim() || '-';
  tdDescription.append(descInput, descPrint);

  const tdGravity = document.createElement('td');
  tdGravity.className = 'rc-col-gravity';
  tdGravity.dataset.label = calculatorUi.tableHeaders.gravity;
  const gravitySelect = buildGravitySelect(factor.gravityClass, code);
  const gravityPrint = document.createElement('span');
  gravityPrint.className = 'rc-print-only';
  gravityPrint.dataset.printGravity = '';
  gravityPrint.textContent = `${factor.gravityClass}: ${shortGravityLabel(factor.gravityClass)}`;
  tdGravity.append(gravitySelect, gravityPrint);

  const tdProbability = document.createElement('td');
  tdProbability.className = 'rc-col-probability';
  tdProbability.dataset.label = calculatorUi.tableHeaders.probability;
  const probabilitySelect = buildProbabilitySelect(factor.probabilityClass, code);
  const probabilityPrint = document.createElement('span');
  probabilityPrint.className = 'rc-print-only';
  probabilityPrint.dataset.printProbability = '';
  probabilityPrint.textContent = `${factor.probabilityClass}: ${shortProbabilityLabel(factor.probabilityClass)}`;
  tdProbability.append(probabilitySelect, probabilityPrint);

  const tdLevel = document.createElement('td');
  tdLevel.className = 'rc-col-level';
  tdLevel.dataset.label = calculatorUi.tableHeaders.level;
  const levelBadge = document.createElement('span');
  levelBadge.className = unacceptable ? 'rc-level-badge is-high' : 'rc-level-badge is-ok';
  levelBadge.dataset.levelBadge = '';
  levelBadge.textContent = String(level);
  tdLevel.append(levelBadge);

  const tdActions = document.createElement('td');
  tdActions.className = 'rc-col-actions';
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'rc-row-actions';

  const moveUpBtn = document.createElement('button');
  moveUpBtn.type = 'button';
  moveUpBtn.className = 'rc-row-btn rc-icon-btn rc-move-btn';
  moveUpBtn.dataset.action = 'move-up';
  moveUpBtn.disabled = index === 0;
  moveUpBtn.title = calculatorUi.moveRowUp;
  moveUpBtn.setAttribute('aria-label', `Mută ${code} mai sus`);
  moveUpBtn.append(createActionIconSvg('move-up'));

  const moveDownBtn = document.createElement('button');
  moveDownBtn.type = 'button';
  moveDownBtn.className = 'rc-row-btn rc-icon-btn rc-move-btn';
  moveDownBtn.dataset.action = 'move-down';
  moveDownBtn.disabled = index === totalCount - 1;
  moveDownBtn.title = calculatorUi.moveRowDown;
  moveDownBtn.setAttribute('aria-label', `Mută ${code} mai jos`);
  moveDownBtn.append(createActionIconSvg('move-down'));

  const duplicateBtn = document.createElement('button');
  duplicateBtn.type = 'button';
  duplicateBtn.className = 'rc-row-btn rc-icon-btn';
  duplicateBtn.dataset.action = 'duplicate';
  duplicateBtn.title = calculatorUi.duplicateRow;
  duplicateBtn.setAttribute('aria-label', `${calculatorUi.duplicateRow} ${code}`);
  const dupLabel = document.createElement('span');
  dupLabel.className = 'rc-action-label';
  dupLabel.textContent = calculatorUi.duplicateRow;
  duplicateBtn.append(createActionIconSvg('duplicate'), dupLabel);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'rc-row-btn rc-icon-btn is-danger';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.title = calculatorUi.deleteRow;
  deleteBtn.setAttribute('aria-label', `${calculatorUi.deleteRow} ${code}`);
  const delLabel = document.createElement('span');
  delLabel.className = 'rc-action-label';
  delLabel.textContent = calculatorUi.deleteRow;
  deleteBtn.append(createActionIconSvg('delete'), delLabel);

  actionsWrap.append(moveUpBtn, moveDownBtn, duplicateBtn, deleteBtn);
  tdActions.append(actionsWrap);

  tr.append(tdCode, tdComponent, tdDescription, tdGravity, tdProbability, tdLevel, tdActions);
  return tr;
}

export function mountRiskCalculator(root: HTMLElement): void {
  const jobInput = root.querySelector<HTMLInputElement>('[data-job-position]')!;
  const printJobTitle = root.querySelector<HTMLElement>('[data-print-job]')!;
  const topbarActions = root.querySelector<HTMLElement>('[data-topbar-actions]')!;
  const topbarLoadExampleBtn = root.querySelector<HTMLButtonElement>('[data-topbar-load-example]')!;
  const topbarResetBtn = root.querySelector<HTMLButtonElement>('[data-topbar-reset]')!;
  const saveIndicator = root.querySelector<HTMLElement>('[data-save-indicator]')!;
  const demoBanner = root.querySelector<HTMLElement>('[data-demo-banner]')!;
  const undoBanner = root.querySelector<HTMLElement>('[data-undo-banner]')!;
  const undoNote = root.querySelector<HTMLElement>('[data-undo-note]')!;
  const tbody = root.querySelector<HTMLTableSectionElement>('[data-factor-rows]')!;
  const tableWrap = root.querySelector<HTMLElement>('[data-table-wrap]')!;
  const emptyState = root.querySelector<HTMLElement>('[data-empty-state]')!;
  const tableFoot = root.querySelector<HTMLElement>('[data-table-foot]')!;
  const reorderLive = root.querySelector<HTMLElement>('[data-reorder-live]')!;

  const globalValueEl = root.querySelector<HTMLElement>('[data-global-value]')!;
  const globalPillEl = root.querySelector<HTMLElement>('[data-global-pill]')!;
  const totalCountEl = root.querySelector<HTMLElement>('[data-total-count]')!;
  const unacceptableCountEl = root.querySelector<HTMLElement>('[data-unacceptable-count]')!;
  const componentSharesList = root.querySelector<HTMLElement>('[data-component-shares]')!;
  const unacceptableBox = root.querySelector<HTMLElement>('[data-unacceptable-box]')!;
  const unacceptableList = root.querySelector<HTMLElement>('[data-unacceptable-list]')!;

  const factorChartSlot = root.querySelector<HTMLElement>('[data-factor-chart]')!;
  const componentChartSlot = root.querySelector<HTMLElement>('[data-component-chart]')!;
  const copyBtn = root.querySelector<HTMLButtonElement>('[data-copy-table]')!;
  const copyStatus = root.querySelector<HTMLElement>('[data-copy-status]')!;
  const copyLive = root.querySelector<HTMLElement>('[data-copy-live]')!;
  const copyGroup = root.querySelector<HTMLElement>('[data-copy-group]')!;
  const copyInfoBtn = root.querySelector<HTMLButtonElement>('[data-copy-info]')!;
  const copyPopover = root.querySelector<HTMLElement>('[data-copy-popover]')!;
  const pdfBtn = root.querySelector<HTMLButtonElement>('[data-download-pdf]')!;
  const pdfLabel = root.querySelector<HTMLElement>('[data-pdf-label]')!;
  const printBtn = root.querySelector<HTMLButtonElement>('[data-print-report]')!;
  const factorSvgBtn = root.querySelector<HTMLButtonElement>('[data-download-factor-svg]')!;
  const factorPngBtn = root.querySelector<HTMLButtonElement>('[data-download-factor-png]')!;
  const componentSvgBtn = root.querySelector<HTMLButtonElement>('[data-download-component-svg]')!;
  const componentPngBtn = root.querySelector<HTMLButtonElement>('[data-download-component-png]')!;
  const feedbackBtn = root.querySelector<HTMLButtonElement>('[data-open-feedback]');
  const feedbackDialog = findFeedbackDialog('risk_calculator');
  const feedback = feedbackDialog ? mountFreeToolFeedback(feedbackDialog) : null;
  const feedbackContext = () => ({
    factorsCount: state.factors.length,
    hasJobPosition: Boolean(state.jobPosition.trim()),
  });
  feedbackBtn?.addEventListener('click', () => {
    feedback?.openManual(feedbackContext());
  });

  const gridCells = [...root.querySelectorAll<HTMLButtonElement>('[data-grid-g][data-grid-p]')];
  const gridInspect = root.querySelector<HTMLElement>('[data-grid-inspect]')!;
  const gridInspectText = root.querySelector<HTMLElement>('[data-grid-inspect-text]')!;
  const gridInspectUsed = root.querySelector<HTMLElement>('[data-grid-inspect-used]')!;
  const gridAddPairBtn = root.querySelector<HTMLButtonElement>('[data-grid-add-pair]')!;

  const saved = loadSavedState();
  const savedIsStarter = saved !== null && isStarterExampleState(saved);
  let state: CalculatorState = saved ?? createDemoState();
  let undoSnapshot: { state: CalculatorState; note: string } | null = null;
  let inspectedPair: { g: GravityClass; p: ProbabilityClass } | null = null;
  let copyTimer: number | undefined;
  let pdfErrorTimer: number | undefined;
  let highlightTimer: number | undefined;
  let highlightedRow: HTMLTableRowElement | null = null;
  let isGeneratingPdf = false;
  let trackedUsage = false;
  let hasSavedThisSession = saved !== null && !savedIsStarter;

  let currentFactorSvg = '';
  let currentComponentSvg = '';

  const cloneState = (s: CalculatorState): CalculatorState => ({
    jobPosition: s.jobPosition,
    factors: s.factors.map((factor) => ({ ...factor })),
  });

  const hasRealWork = (s: CalculatorState): boolean =>
    !isStarterExampleState(s) && (s.factors.length > 0 || s.jobPosition.trim().length > 0);

  const restoreFocusIfHidden = (preferTable = false) => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !active.closest('[hidden]')) return;
    if (preferTable && !tableWrap.hidden) {
      root
        .querySelector<HTMLButtonElement>('.editor-card [data-add-factor]')
        ?.focus({ preventScroll: true });
    } else if (!undoBanner.hidden) {
      root.querySelector<HTMLButtonElement>('[data-undo-reset]')?.focus({ preventScroll: true });
    } else if (!emptyState.hidden) {
      emptyState
        .querySelector<HTMLButtonElement>('[data-add-factor]')
        ?.focus({ preventScroll: true });
    } else {
      root
        .querySelector<HTMLButtonElement>('.editor-card [data-add-factor]')
        ?.focus({ preventScroll: true });
    }
  };

  const markUsed = (action: string) => {
    if (trackedUsage) return;
    trackedUsage = true;
    track('risk_calculator_used', { action });
  };

  const syncTopbarControls = () => {
    const matchesDemo = isStarterExampleState(state);
    const demoBannerVisible = matchesDemo && undoSnapshot === null;
    const isBlank = state.factors.length === 0 && state.jobPosition.trim().length === 0;
    topbarLoadExampleBtn.hidden = matchesDemo;
    topbarResetBtn.hidden = demoBannerVisible || isBlank;
    saveIndicator.hidden = !hasSavedThisSession || matchesDemo;
    topbarActions.hidden =
      topbarLoadExampleBtn.hidden && topbarResetBtn.hidden && saveIndicator.hidden;
  };

  const syncExportButtons = () => {
    const hasFactors = state.factors.length > 0;
    copyBtn.disabled = !hasFactors;
    pdfBtn.disabled = !hasFactors || isGeneratingPdf;
    printBtn.disabled = !hasFactors;
    factorSvgBtn.disabled = !hasFactors;
    factorPngBtn.disabled = !hasFactors;
    componentSvgBtn.disabled = !hasFactors;
    componentPngBtn.disabled = !hasFactors;
  };

  const persist = () => {
    const ok = saveState(state);
    if (ok) hasSavedThisSession = true;
    syncTopbarControls();
  };

  const resizeAllTextareas = () => {
    for (const ta of tbody.querySelectorAll<HTMLTextAreaElement>(
      'textarea[data-field="description"]'
    )) {
      resizeTextarea(ta);
    }
  };

  const renderGridState = () => {
    const codesByPair = gridCellFactorCodes(state.factors);

    for (const cell of gridCells) {
      const g = Number(cell.dataset.gridG) as GravityClass;
      const p = Number(cell.dataset.gridP) as ProbabilityClass;
      const lvl = riskLevel(g, p);
      const usedCodes = codesByPair.get(`${g}-${p}`) ?? [];
      const count = usedCodes.length;
      cell.classList.toggle('is-used', count > 0);
      const countBadge = cell.querySelector<HTMLElement>('[data-grid-count]');
      if (countBadge) {
        countBadge.hidden = count === 0;
        if (count > 0) countBadge.textContent = `×${count}`;
      }
      cell.setAttribute(
        'aria-label',
        count > 0
          ? `Gravitate ${g}, Probabilitate ${p}, nivel de risc ${lvl}, ${factorCountLabel(count)} (${usedCodes.join(', ')})`
          : `Gravitate ${g}, Probabilitate ${p}, nivel de risc ${lvl}`
      );
      const selected = inspectedPair?.g === g && inspectedPair?.p === p;
      cell.classList.toggle('is-selected', selected);
      cell.setAttribute('aria-pressed', String(selected));
    }

    if (inspectedPair) {
      const level = riskLevel(inspectedPair.g, inspectedPair.p);
      const freq = probabilityFrequency(inspectedPair.p);
      const verdict = isUnacceptableRiskLevel(level) ? 'Inacceptabil (> 3)' : 'Acceptabil (≤ 3)';
      gridInspectText.textContent = `Gravitate ${inspectedPair.g} (${gravityConsequence(inspectedPair.g)}) × Probabilitate ${inspectedPair.p} (${freq.label}, ${freq.period}): nivel parțial ${level}, ${verdict.toLowerCase()}`;
      const usedCodes = codesByPair.get(`${inspectedPair.g}-${inspectedPair.p}`) ?? [];
      if (usedCodes.length > 0) {
        gridInspectUsed.textContent = `Folosit de: ${usedCodes.join(', ')}`;
        gridInspectUsed.hidden = false;
      } else {
        gridInspectUsed.hidden = true;
      }
      gridAddPairBtn.textContent = `Adaugă factor cu G${inspectedPair.g} × P${inspectedPair.p}`;
      gridInspect.hidden = false;
    } else {
      gridInspect.hidden = true;
    }
  };

  const renderComputedViews = () => {
    const summary = computeSummary(state.factors);

    printJobTitle.textContent = state.jobPosition.trim()
      ? `Post de lucru: ${state.jobPosition.trim()}`
      : 'Post de lucru nespecificat';

    demoBanner.hidden = !isStarterExampleState(state) || undoSnapshot !== null;
    if (undoSnapshot) {
      undoNote.textContent = undoSnapshot.note;
      undoBanner.hidden = false;
    } else {
      undoBanner.hidden = true;
    }
    syncTopbarControls();
    syncExportButtons();

    if (summary.globalLevel === null) {
      globalValueEl.textContent = '-';
      globalPillEl.textContent = calculatorUi.summaryEmptyPill;
      globalPillEl.className = 'rc-status-pill is-empty';
    } else {
      globalValueEl.textContent = formatRomanianDecimal(summary.globalLevel);
      globalPillEl.textContent = summary.isOverLimit
        ? calculatorUi.summaryOverLimitPill
        : calculatorUi.summaryAcceptablePill;
      globalPillEl.className = summary.isOverLimit
        ? 'rc-status-pill is-over'
        : 'rc-status-pill is-ok';
    }

    totalCountEl.textContent = String(summary.totalCount);
    unacceptableCountEl.textContent = String(summary.unacceptable.length);
    unacceptableCountEl.classList.toggle('is-high', summary.unacceptable.length > 0);

    componentSharesList.replaceChildren(
      ...summary.componentBreakdown.map((item) => {
        const li = document.createElement('li');
        li.className = 'rc-share-item';
        const name = document.createElement('span');
        name.className = 'rc-share-name';
        name.textContent = item.label;
        const value = document.createElement('span');
        value.className = 'rc-share-val';
        value.textContent = `${formatRomanianPercent(item.share)} (${item.count})`;
        li.append(name, value);
        return li;
      })
    );

    if (summary.unacceptable.length > 0) {
      unacceptableBox.hidden = false;
      unacceptableList.replaceChildren(
        ...summary.unacceptable.map((item) => {
          const li = document.createElement('li');
          li.className = 'rc-unacc-item';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'rc-unacc-btn';
          btn.dataset.jumpRow = item.factor.id;
          const badge = document.createElement('span');
          badge.className = 'rc-unacc-badge';
          badge.textContent = `${item.code} · Nivel ${item.level}`;
          const text = document.createElement('span');
          text.className = 'rc-unacc-text';
          const desc = item.factor.description.trim();
          text.textContent = desc
            ? `${desc} (${workSystemComponentLabels[item.factor.component]})`
            : workSystemComponentLabels[item.factor.component];
          btn.append(badge, text);
          li.append(btn);
          return li;
        })
      );
    } else {
      unacceptableBox.hidden = true;
      unacceptableList.replaceChildren();
    }

    currentFactorSvg = renderFactorLevelsChartSvg({
      jobPosition: state.jobPosition,
      factors: state.factors,
    });
    currentComponentSvg = renderComponentSharesChartSvg({
      jobPosition: state.jobPosition,
      factors: state.factors,
    });
    factorChartSlot.innerHTML = currentFactorSvg;
    componentChartSlot.innerHTML = currentComponentSvg;

    renderGridState();
  };

  let activeDrag: {
    pointerId: number;
    handle: HTMLButtonElement;
    sourceRow: HTMLTableRowElement;
    fromIndex: number;
    startY: number;
    started: boolean;
    targetIndex: number;
    indicatorRow: HTMLTableRowElement | null;
    indicatorClass: 'is-drop-before' | 'is-drop-after' | null;
  } | null = null;

  const clearDragIndicator = () => {
    if (activeDrag?.indicatorRow && activeDrag.indicatorClass) {
      activeDrag.indicatorRow.classList.remove(activeDrag.indicatorClass);
      activeDrag.indicatorRow = null;
      activeDrag.indicatorClass = null;
    }
  };

  const updateDragTarget = (clientY: number) => {
    if (!activeDrag) return;
    const rows = [...tbody.querySelectorAll<HTMLTableRowElement>('tr[data-row-id]')];
    let slot = rows.length;
    for (let i = 0; i < rows.length; i += 1) {
      const rect = rows[i]!.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        slot = i;
        break;
      }
    }

    clearDragIndicator();
    if (slot === activeDrag.fromIndex || slot === activeDrag.fromIndex + 1) {
      activeDrag.targetIndex = activeDrag.fromIndex;
      return;
    }

    if (slot < activeDrag.fromIndex) {
      activeDrag.targetIndex = slot;
      const targetRow = rows[slot] ?? null;
      if (targetRow) {
        targetRow.classList.add('is-drop-before');
        activeDrag.indicatorRow = targetRow;
        activeDrag.indicatorClass = 'is-drop-before';
      }
    } else {
      activeDrag.targetIndex = slot - 1;
      const targetRow = rows[slot - 1] ?? null;
      if (targetRow) {
        targetRow.classList.add('is-drop-after');
        activeDrag.indicatorRow = targetRow;
        activeDrag.indicatorClass = 'is-drop-after';
      }
    }
  };

  function cleanupDrag(): void {
    if (!activeDrag) return;
    clearDragIndicator();
    activeDrag.sourceRow.classList.remove('is-dragging');
    tbody.classList.remove('is-dragging-rows');
    if (activeDrag.handle.hasPointerCapture?.(activeDrag.pointerId)) {
      activeDrag.handle.releasePointerCapture(activeDrag.pointerId);
    }
    window.removeEventListener('pointermove', onDragPointerMove);
    window.removeEventListener('pointerup', onDragPointerUp);
    window.removeEventListener('pointercancel', onDragCancel);
    window.removeEventListener('keydown', onDragKeyDown);
    window.removeEventListener('blur', onDragCancel);
    activeDrag = null;
  }

  function onDragPointerMove(event: PointerEvent): void {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    if (event.buttons === 0) {
      cleanupDrag();
      return;
    }
    if (!activeDrag.started) {
      if (Math.abs(event.clientY - activeDrag.startY) < 4) return;
      activeDrag.started = true;
      tbody.classList.add('is-dragging-rows');
      activeDrag.sourceRow.classList.add('is-dragging');
    }
    updateDragTarget(event.clientY);
  }

  function onDragPointerUp(event: PointerEvent): void {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    const { started, fromIndex, targetIndex } = activeDrag;
    cleanupDrag();
    if (started && targetIndex !== fromIndex) {
      reorderFactor(fromIndex, targetIndex, 'handle', true);
    }
  }

  function onDragCancel(): void {
    cleanupDrag();
  }

  function onDragKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    cleanupDrag();
  }

  const renderTable = () => {
    cleanupDrag();
    const isEmpty = state.factors.length === 0;
    tableWrap.hidden = isEmpty;
    emptyState.hidden = !isEmpty;
    tableFoot.hidden = isEmpty;

    const totalCount = state.factors.length;
    tbody.replaceChildren(
      ...state.factors.map((factor, index) => createFactorRowElement(factor, index, totalCount))
    );
    resizeAllTextareas();
  };

  const flashRowHighlight = (row: HTMLTableRowElement, durationMs = 1500) => {
    if (highlightedRow && highlightedRow !== row) {
      highlightedRow.classList.remove('is-highlighted');
    }
    highlightedRow = row;
    row.classList.add('is-highlighted');
    if (highlightTimer !== undefined) window.clearTimeout(highlightTimer);
    highlightTimer = window.setTimeout(() => {
      row.classList.remove('is-highlighted');
      if (highlightedRow === row) highlightedRow = null;
    }, durationMs);
  };

  const reorderFactor = (
    fromIndex: number,
    toIndex: number,
    focusTarget: 'handle' | 'move-up' | 'move-down',
    preventScroll = false
  ) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= state.factors.length ||
      toIndex >= state.factors.length
    ) {
      return;
    }

    const movedId = state.factors[fromIndex]!.id;
    state = { ...state, factors: moveFactor(state.factors, fromIndex, toIndex) };
    undoSnapshot = null;
    persist();
    renderTable();
    renderComputedViews();

    const movedRow = tbody.querySelector<HTMLTableRowElement>(`tr[data-row-id="${movedId}"]`);
    if (movedRow) {
      flashRowHighlight(movedRow, 900);
      if (focusTarget === 'handle') {
        movedRow.querySelector<HTMLButtonElement>('[data-drag-handle]')?.focus({ preventScroll });
      } else if (focusTarget === 'move-up') {
        const selector =
          toIndex === 0 ? 'button[data-action="move-down"]' : 'button[data-action="move-up"]';
        movedRow.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll });
      } else {
        const selector =
          toIndex === state.factors.length - 1
            ? 'button[data-action="move-up"]'
            : 'button[data-action="move-down"]';
        movedRow.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll });
      }
    }

    reorderLive.textContent = `${calculatorUi.reorderAnnouncementPrefix} ${factorCode(toIndex)}.`;
    markUsed('reorder_row');
  };

  const renderAll = () => {
    jobInput.value = state.jobPosition;
    renderTable();
    renderComputedViews();
  };

  const updateRowBadgesOnly = (tr: HTMLTableRowElement, factor: CalculatorFactor) => {
    const level = riskLevel(factor.gravityClass, factor.probabilityClass);
    const unacceptable = isUnacceptableRiskLevel(level);
    tr.className = unacceptable ? 'rc-row is-unacceptable' : 'rc-row';

    const badge = tr.querySelector<HTMLElement>('[data-level-badge]');
    if (badge) {
      badge.textContent = String(level);
      badge.className = unacceptable ? 'rc-level-badge is-high' : 'rc-level-badge is-ok';
    }

    const printComponent = tr.querySelector<HTMLElement>('[data-print-component]');
    if (printComponent) printComponent.textContent = workSystemComponentLabels[factor.component];

    const printDescription = tr.querySelector<HTMLElement>('[data-print-description]');
    if (printDescription) printDescription.textContent = factor.description.trim() || '-';

    const printGravity = tr.querySelector<HTMLElement>('[data-print-gravity]');
    if (printGravity) {
      printGravity.textContent = `${factor.gravityClass}: ${shortGravityLabel(factor.gravityClass)}`;
    }

    const printProbability = tr.querySelector<HTMLElement>('[data-print-probability]');
    if (printProbability) {
      printProbability.textContent = `${factor.probabilityClass}: ${shortProbabilityLabel(factor.probabilityClass)}`;
    }
  };

  const addFactor = (overrides?: Partial<CalculatorFactor>, focusDescription = true) => {
    const lastComponent = state.factors.at(-1)?.component ?? 'means_of_production';
    const nextFactor: CalculatorFactor = {
      ...createEmptyFactor(lastComponent),
      ...overrides,
      id: createFactorId(),
    };
    state = {
      ...state,
      factors: [...state.factors, nextFactor],
    };
    undoSnapshot = null;
    persist();
    renderTable();
    renderComputedViews();
    markUsed('add_factor');

    if (focusDescription) {
      const row = tbody.querySelector<HTMLTableRowElement>(`[data-row-id="${nextFactor.id}"]`);
      row?.querySelector<HTMLTextAreaElement>('[data-field="description"]')?.focus();
    }
  };

  jobInput.addEventListener('input', () => {
    state = { ...state, jobPosition: jobInput.value };
    undoSnapshot = null;
    persist();
    renderComputedViews();
    markUsed('job_position');
  });

  tbody.addEventListener('input', (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.field !== 'description') return;
    const textarea = target as HTMLTextAreaElement;
    resizeTextarea(textarea);
    const tr = textarea.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const factor = state.factors.find((item) => item.id === tr.dataset.rowId);
    if (!factor) return;
    factor.description = textarea.value;
    undoSnapshot = null;
    updateRowBadgesOnly(tr, factor);
    persist();
    renderComputedViews();
    markUsed('edit_description');
  });

  tbody.addEventListener('change', (event) => {
    const target = event.target as HTMLSelectElement;
    const field = target.dataset.field;
    if (!field || field === 'description') return;
    const tr = target.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const factor = state.factors.find((item) => item.id === tr.dataset.rowId);
    if (!factor) return;

    if (field === 'component') {
      factor.component = target.value as WorkSystemComponent;
    } else if (field === 'gravity') {
      factor.gravityClass = Number(target.value) as GravityClass;
    } else if (field === 'probability') {
      factor.probabilityClass = Number(target.value) as ProbabilityClass;
    }

    undoSnapshot = null;
    updateRowBadgesOnly(tr, factor);
    persist();
    renderComputedViews();
    markUsed(`change_${field}`);
  });

  tbody.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const handle = (event.target as Element).closest<HTMLButtonElement>('[data-drag-handle]');
    if (!handle || handle.disabled) return;
    event.preventDefault();
    if (activeDrag) return;
    const tr = handle.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const index = state.factors.findIndex((item) => item.id === tr.dataset.rowId);
    if (index < 0) return;
    const targetIndex = event.key === 'ArrowUp' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= state.factors.length) return;
    reorderFactor(index, targetIndex, 'handle');
  });

  tbody.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || activeDrag || state.factors.length < 2) return;
    const handle = (event.target as Element).closest<HTMLButtonElement>('[data-drag-handle]');
    if (!handle || handle.disabled) return;
    const sourceRow = handle.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!sourceRow) return;
    const fromIndex = state.factors.findIndex((item) => item.id === sourceRow.dataset.rowId);
    if (fromIndex < 0) return;

    event.preventDefault();
    handle.focus({ preventScroll: true });
    try {
      handle.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic pointer events have no active pointer to capture.
    }

    activeDrag = {
      pointerId: event.pointerId,
      handle,
      sourceRow,
      fromIndex,
      startY: event.clientY,
      started: false,
      targetIndex: fromIndex,
      indicatorRow: null,
      indicatorClass: null,
    };

    window.addEventListener('pointermove', onDragPointerMove);
    window.addEventListener('pointerup', onDragPointerUp);
    window.addEventListener('pointercancel', onDragCancel);
    window.addEventListener('keydown', onDragKeyDown);
    window.addEventListener('blur', onDragCancel);
  });

  tbody.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled) return;
    const tr = button.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const index = state.factors.findIndex((item) => item.id === tr.dataset.rowId);
    if (index < 0) return;

    if (button.dataset.action === 'move-up') {
      reorderFactor(index, index - 1, 'move-up');
    } else if (button.dataset.action === 'move-down') {
      reorderFactor(index, index + 1, 'move-down');
    } else if (button.dataset.action === 'duplicate') {
      const copy: CalculatorFactor = { ...state.factors[index]!, id: createFactorId() };
      const next = [...state.factors];
      next.splice(index + 1, 0, copy);
      state = { ...state, factors: next };
      undoSnapshot = null;
      persist();
      renderTable();
      renderComputedViews();
      const inserted = tbody.querySelector<HTMLTextAreaElement>(
        `tr[data-row-id="${copy.id}"] textarea[data-field="description"]`
      );
      inserted?.focus();
      markUsed('duplicate_row');
    } else if (button.dataset.action === 'delete') {
      const next = state.factors.filter((_, i) => i !== index);
      state = { ...state, factors: next };
      undoSnapshot = null;
      persist();
      renderTable();
      renderComputedViews();
      if (next.length > 0) {
        const targetFactor = next[Math.min(index, next.length - 1)]!;
        const targetInput = tbody.querySelector<HTMLTextAreaElement>(
          `tr[data-row-id="${targetFactor.id}"] textarea[data-field="description"]`
        );
        targetInput?.focus();
      } else {
        root.querySelector<HTMLButtonElement>('[data-add-factor]')?.focus();
      }
      markUsed('delete_row');
    }
  });

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-add-factor]')) {
    button.addEventListener('click', () => addFactor(undefined, true));
  }

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-load-example]')) {
    button.addEventListener('click', () => {
      const fromEmptyState = Boolean(button.closest('.empty-table'));
      if (hasRealWork(state)) {
        undoSnapshot = {
          state: cloneState(state),
          note: calculatorUi.loadExampleDoneNote,
        };
      } else if (undoSnapshot && hasRealWork(undoSnapshot.state)) {
        undoSnapshot = {
          state: undoSnapshot.state,
          note: calculatorUi.loadExampleDoneNote,
        };
      } else {
        undoSnapshot = null;
      }
      state = createDemoState();
      persist();
      renderAll();
      restoreFocusIfHidden(fromEmptyState);
      markUsed('load_example');
    });
  }

  const clearAll = () => {
    if (hasRealWork(state)) {
      undoSnapshot = {
        state: cloneState(state),
        note: calculatorUi.resetDoneNote,
      };
    } else if (undoSnapshot && hasRealWork(undoSnapshot.state)) {
      undoSnapshot = {
        state: undoSnapshot.state,
        note: calculatorUi.resetDoneNote,
      };
    } else if (state.factors.length > 0 || state.jobPosition.trim().length > 0) {
      undoSnapshot = {
        state: cloneState(state),
        note: calculatorUi.resetDoneNote,
      };
    }
    state = { jobPosition: '', factors: [] };
    persist();
    renderAll();
    restoreFocusIfHidden();
    markUsed('reset');
  };

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
    button.addEventListener('click', clearAll);
  }

  root.querySelector<HTMLButtonElement>('[data-undo-reset]')?.addEventListener('click', () => {
    if (!undoSnapshot) return;
    state = undoSnapshot.state;
    undoSnapshot = null;
    persist();
    renderAll();
    restoreFocusIfHidden();
  });

  for (const cell of gridCells) {
    cell.addEventListener('click', () => {
      const g = Number(cell.dataset.gridG) as GravityClass;
      const p = Number(cell.dataset.gridP) as ProbabilityClass;
      if (inspectedPair?.g === g && inspectedPair?.p === p) {
        inspectedPair = null;
      } else {
        inspectedPair = { g, p };
      }
      renderGridState();
      markUsed('inspect_grid');
    });
  }

  gridAddPairBtn.addEventListener('click', () => {
    if (!inspectedPair) return;
    addFactor({ gravityClass: inspectedPair.g, probabilityClass: inspectedPair.p }, true);
  });

  unacceptableList.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-jump-row]');
    if (!button) return;
    const rowId = button.dataset.jumpRow;
    if (!rowId) return;
    const row = tbody.querySelector<HTMLTableRowElement>(`tr[data-row-id="${rowId}"]`);
    if (!row) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    flashRowHighlight(row, 1500);
    row.querySelector<HTMLTextAreaElement>('textarea[data-field="description"]')?.focus({
      preventScroll: true,
    });
  });

  const setCopyPopoverOpen = (open: boolean) => {
    copyPopover.hidden = !open;
    copyInfoBtn.setAttribute('aria-expanded', String(open));
  };

  copyInfoBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setCopyPopoverOpen(Boolean(copyPopover.hidden));
  });

  document.addEventListener('pointerdown', (event) => {
    if (copyPopover.hidden) return;
    const target = event.target as Node;
    if (!copyGroup.contains(target) && !copyPopover.contains(target)) {
      setCopyPopoverOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || copyPopover.hidden) return;
    const focusInside =
      copyGroup.contains(document.activeElement) || copyPopover.contains(document.activeElement);
    setCopyPopoverOpen(false);
    if (focusInside) copyInfoBtn.focus();
  });

  copyBtn.addEventListener('click', async () => {
    if (state.factors.length === 0) return;
    try {
      await copyTableToClipboard({
        jobPosition: state.jobPosition,
        factors: state.factors,
      });
      copyStatus.textContent = calculatorUi.copiedTable;
      copyLive.textContent = calculatorUi.copiedTable;
      copyBtn.classList.remove('is-copy-error', 'is-copied');
      void copyBtn.offsetWidth;
      copyBtn.classList.add('is-copied');
      track('risk_calculator_exported', { format: 'clipboard_table' });
      feedback?.schedulePostExport('copy_table', feedbackContext());
    } catch {
      copyStatus.textContent = calculatorUi.copyFailed;
      copyLive.textContent = calculatorUi.copyFailed;
      copyBtn.classList.remove('is-copied');
      copyBtn.classList.add('is-copy-error');
    }

    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copyBtn.classList.remove('is-copied', 'is-copy-error');
      copyStatus.textContent = calculatorUi.copiedTable;
      copyLive.textContent = '';
    }, 2400);
  });

  const fileSuffix = () => {
    const slug = slugifyFilenamePart(state.jobPosition);
    return slug ? `-${slug}` : '';
  };

  pdfBtn.addEventListener('click', async () => {
    if (isGeneratingPdf || state.factors.length === 0) return;
    isGeneratingPdf = true;
    syncExportButtons();
    pdfLabel.textContent = calculatorUi.downloadingPdf;
    if (pdfErrorTimer !== undefined) window.clearTimeout(pdfErrorTimer);

    try {
      const { downloadRiskReportPdf } = await import('./pdf');
      await downloadRiskReportPdf(
        {
          jobPosition: state.jobPosition,
          factors: state.factors,
        },
        `evaluare-risc-incdpm${fileSuffix()}.pdf`
      );
      track('risk_calculator_exported', { format: 'pdf' });
      feedback?.schedulePostExport('download_pdf', feedbackContext());
      pdfLabel.textContent = calculatorUi.downloadPdf;
    } catch {
      pdfLabel.textContent = calculatorUi.downloadPdfFailed;
      pdfErrorTimer = window.setTimeout(() => {
        pdfLabel.textContent = calculatorUi.downloadPdf;
      }, 2600);
    } finally {
      isGeneratingPdf = false;
      syncExportButtons();
    }
  });

  printBtn.addEventListener('click', () => {
    if (state.factors.length === 0) return;
    track('risk_calculator_exported', { format: 'print' });
    window.print();
  });

  factorSvgBtn.addEventListener('click', () => {
    if (state.factors.length === 0) return;
    downloadSvg(currentFactorSvg, `niveluri-risc-incdpm${fileSuffix()}.svg`);
    track('risk_calculator_exported', { format: 'factor_svg' });
    feedback?.schedulePostExport('download_factor_svg', feedbackContext());
  });

  const bindPngDownload = (
    button: HTMLButtonElement,
    getSvg: () => string,
    prefix: string,
    format: 'factor_png' | 'component_png'
  ) => {
    let errorTimer: number | undefined;
    button.addEventListener('click', async () => {
      if (state.factors.length === 0) return;
      try {
        await downloadPngFromSvg(getSvg(), `${prefix}${fileSuffix()}.png`);
        track('risk_calculator_exported', { format });
        feedback?.schedulePostExport(`download_${format}`, feedbackContext());
      } catch {
        button.textContent = calculatorUi.downloadPngFailed;
        if (errorTimer !== undefined) window.clearTimeout(errorTimer);
        errorTimer = window.setTimeout(() => {
          button.textContent = calculatorUi.downloadPng;
        }, 2600);
      }
    });
  };

  bindPngDownload(factorPngBtn, () => currentFactorSvg, 'niveluri-risc-incdpm', 'factor_png');

  componentSvgBtn.addEventListener('click', () => {
    if (state.factors.length === 0) return;
    downloadSvg(currentComponentSvg, `pondere-componente-incdpm${fileSuffix()}.svg`);
    track('risk_calculator_exported', { format: 'component_svg' });
    feedback?.schedulePostExport('download_component_svg', feedbackContext());
  });

  bindPngDownload(
    componentPngBtn,
    () => currentComponentSvg,
    'pondere-componente-incdpm',
    'component_png'
  );

  let resizeRaf: number | undefined;
  window.addEventListener('resize', () => {
    if (resizeRaf !== undefined) window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(resizeAllTextareas);
  });

  renderAll();
  window.requestAnimationFrame(resizeAllTextareas);
}
