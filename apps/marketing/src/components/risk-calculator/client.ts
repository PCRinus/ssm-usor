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
  formatRomanianDecimal,
  formatRomanianPercent,
  orderedComponents,
} from './model';
import { loadSavedState, saveState } from './storage';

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
    option.textContent = `${g}: ${gravityConsequence(g)}`;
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
    const freq = probabilityFrequency(p);
    const option = document.createElement('option');
    option.value = String(p);
    option.textContent = `${p}: ${freq.label} (${freq.period})`;
    option.selected = p === selected;
    select.append(option);
  }
  return select;
}

function createFactorRowElement(factor: CalculatorFactor, index: number): HTMLTableRowElement {
  const code = factorCode(index);
  const level = riskLevel(factor.gravityClass, factor.probabilityClass);
  const unacceptable = isUnacceptableRiskLevel(level);

  const tr = document.createElement('tr');
  tr.dataset.rowId = factor.id;
  tr.className = unacceptable ? 'rc-row is-unacceptable' : 'rc-row';

  const tdCode = document.createElement('td');
  tdCode.className = 'rc-col-code';
  tdCode.dataset.label = calculatorUi.tableHeaders.code;
  const codeTag = document.createElement('span');
  codeTag.className = 'rc-code-tag';
  codeTag.dataset.codeCell = '';
  codeTag.textContent = code;
  tdCode.append(codeTag);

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
  const descInput = document.createElement('input');
  descInput.type = 'text';
  descInput.className = 'rc-input';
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
  gravityPrint.textContent = `${factor.gravityClass}: ${gravityConsequence(factor.gravityClass)}`;
  tdGravity.append(gravitySelect, gravityPrint);

  const tdProbability = document.createElement('td');
  tdProbability.className = 'rc-col-probability';
  tdProbability.dataset.label = calculatorUi.tableHeaders.probability;
  const probabilitySelect = buildProbabilitySelect(factor.probabilityClass, code);
  const probabilityPrint = document.createElement('span');
  probabilityPrint.className = 'rc-print-only';
  probabilityPrint.dataset.printProbability = '';
  const freq = probabilityFrequency(factor.probabilityClass);
  probabilityPrint.textContent = `${factor.probabilityClass}: ${freq.label}`;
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

  const duplicateBtn = document.createElement('button');
  duplicateBtn.type = 'button';
  duplicateBtn.className = 'rc-row-btn';
  duplicateBtn.dataset.action = 'duplicate';
  duplicateBtn.textContent = calculatorUi.duplicateRow;
  duplicateBtn.setAttribute('aria-label', `${calculatorUi.duplicateRow} ${code}`);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'rc-row-btn is-danger';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.textContent = calculatorUi.deleteRow;
  deleteBtn.setAttribute('aria-label', `${calculatorUi.deleteRow} ${code}`);

  actionsWrap.append(duplicateBtn, deleteBtn);
  tdActions.append(actionsWrap);

  tr.append(tdCode, tdComponent, tdDescription, tdGravity, tdProbability, tdLevel, tdActions);
  return tr;
}

export function mountRiskCalculator(root: HTMLElement): void {
  const jobInput = root.querySelector<HTMLInputElement>('[data-job-position]')!;
  const printJobTitle = root.querySelector<HTMLElement>('[data-print-job]')!;
  const saveIndicator = root.querySelector<HTMLElement>('[data-save-indicator]')!;
  const demoBanner = root.querySelector<HTMLElement>('[data-demo-banner]')!;
  const undoBanner = root.querySelector<HTMLElement>('[data-undo-banner]')!;
  const tbody = root.querySelector<HTMLTableSectionElement>('[data-factor-rows]')!;
  const tableWrap = root.querySelector<HTMLElement>('[data-table-wrap]')!;
  const emptyState = root.querySelector<HTMLElement>('[data-empty-state]')!;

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
  const copyLabel = root.querySelector<HTMLElement>('[data-copy-label]')!;

  const gridCells = [...root.querySelectorAll<HTMLButtonElement>('[data-grid-g][data-grid-p]')];
  const gridInspect = root.querySelector<HTMLElement>('[data-grid-inspect]')!;
  const gridInspectText = root.querySelector<HTMLElement>('[data-grid-inspect-text]')!;
  const gridAddPairBtn = root.querySelector<HTMLButtonElement>('[data-grid-add-pair]')!;

  const saved = loadSavedState();
  let state: CalculatorState = saved ?? createDemoState();
  let previousBeforeReset: CalculatorState | null = null;
  let inspectedPair: { g: GravityClass; p: ProbabilityClass } | null = null;
  let copyTimer: number | undefined;
  let trackedUsage = false;

  let currentFactorSvg = '';
  let currentComponentSvg = '';

  const markUsed = (action: string) => {
    if (trackedUsage) return;
    trackedUsage = true;
    track('risk_calculator_used', { action });
  };

  const persist = () => {
    const ok = saveState(state);
    saveIndicator.hidden = !ok;
  };

  const renderGridState = () => {
    const activePairs = new Map<string, number>();
    for (const factor of state.factors) {
      const key = `${factor.gravityClass}-${factor.probabilityClass}`;
      activePairs.set(key, (activePairs.get(key) ?? 0) + 1);
    }

    for (const cell of gridCells) {
      const g = Number(cell.dataset.gridG);
      const p = Number(cell.dataset.gridP);
      const count = activePairs.get(`${g}-${p}`) ?? 0;
      cell.classList.toggle('is-used', count > 0);
      const selected = inspectedPair?.g === g && inspectedPair?.p === p;
      cell.classList.toggle('is-selected', selected);
      cell.setAttribute('aria-pressed', String(selected));
    }

    if (inspectedPair) {
      const level = riskLevel(inspectedPair.g, inspectedPair.p);
      const freq = probabilityFrequency(inspectedPair.p);
      const verdict = isUnacceptableRiskLevel(level) ? 'Inacceptabil (> 3)' : 'Acceptabil (≤ 3)';
      gridInspectText.textContent = `Gravitate ${inspectedPair.g} (${gravityConsequence(inspectedPair.g)}) × Probabilitate ${inspectedPair.p} (${freq.label}, ${freq.period}): nivel parțial ${level}, ${verdict.toLowerCase()}`;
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

    demoBanner.hidden = !state.isDemo || state.factors.length === 0;
    undoBanner.hidden = previousBeforeReset === null;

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
          const badge = document.createElement('span');
          badge.className = 'rc-unacc-badge';
          badge.textContent = `${item.code} · Nivel ${item.level}`;
          const text = document.createElement('span');
          text.className = 'rc-unacc-text';
          const desc = item.factor.description.trim();
          text.textContent = desc
            ? `${desc} (${workSystemComponentLabels[item.factor.component]})`
            : workSystemComponentLabels[item.factor.component];
          li.append(badge, text);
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

  const renderTable = () => {
    const isEmpty = state.factors.length === 0;
    tableWrap.hidden = isEmpty;
    emptyState.hidden = !isEmpty;

    tbody.replaceChildren(
      ...state.factors.map((factor, index) => createFactorRowElement(factor, index))
    );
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
      printGravity.textContent = `${factor.gravityClass}: ${gravityConsequence(factor.gravityClass)}`;
    }

    const printProbability = tr.querySelector<HTMLElement>('[data-print-probability]');
    if (printProbability) {
      const freq = probabilityFrequency(factor.probabilityClass);
      printProbability.textContent = `${factor.probabilityClass}: ${freq.label}`;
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
      isDemo: false,
      factors: [...state.factors, nextFactor],
    };
    previousBeforeReset = null;
    persist();
    renderTable();
    renderComputedViews();
    markUsed('add_factor');

    if (focusDescription) {
      const row = tbody.querySelector<HTMLTableRowElement>(`[data-row-id="${nextFactor.id}"]`);
      row?.querySelector<HTMLInputElement>('[data-field="description"]')?.focus();
    }
  };

  jobInput.addEventListener('input', () => {
    state = { ...state, jobPosition: jobInput.value, isDemo: false };
    previousBeforeReset = null;
    persist();
    renderComputedViews();
    markUsed('job_position');
  });

  tbody.addEventListener('input', (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.field !== 'description') return;
    const tr = target.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const factor = state.factors.find((item) => item.id === tr.dataset.rowId);
    if (!factor) return;
    factor.description = (target as HTMLInputElement).value;
    state.isDemo = false;
    previousBeforeReset = null;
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

    state.isDemo = false;
    previousBeforeReset = null;
    updateRowBadgesOnly(tr, factor);
    persist();
    renderComputedViews();
    markUsed(`change_${field}`);
  });

  tbody.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement;
    if (target.dataset.field !== 'description') return;
    const tr = target.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr || tr !== tbody.lastElementChild) return;
    event.preventDefault();
    addFactor(undefined, true);
  });

  tbody.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    const tr = button.closest<HTMLTableRowElement>('tr[data-row-id]');
    if (!tr) return;
    const index = state.factors.findIndex((item) => item.id === tr.dataset.rowId);
    if (index < 0) return;

    if (button.dataset.action === 'duplicate') {
      const copy: CalculatorFactor = { ...state.factors[index]!, id: createFactorId() };
      const next = [...state.factors];
      next.splice(index + 1, 0, copy);
      state = { ...state, isDemo: false, factors: next };
      previousBeforeReset = null;
      persist();
      renderTable();
      renderComputedViews();
      const inserted = tbody.querySelector<HTMLInputElement>(
        `tr[data-row-id="${copy.id}"] input[data-field="description"]`
      );
      inserted?.focus();
      markUsed('duplicate_row');
    } else if (button.dataset.action === 'delete') {
      const next = state.factors.filter((_, i) => i !== index);
      state = { ...state, isDemo: false, factors: next };
      previousBeforeReset = null;
      persist();
      renderTable();
      renderComputedViews();
      if (next.length > 0) {
        const targetFactor = next[Math.min(index, next.length - 1)]!;
        const targetInput = tbody.querySelector<HTMLInputElement>(
          `tr[data-row-id="${targetFactor.id}"] input[data-field="description"]`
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
      state = createDemoState();
      previousBeforeReset = null;
      persist();
      renderAll();
      markUsed('load_example');
    });
  }

  const clearAll = () => {
    if (state.factors.length > 0 || state.jobPosition.trim().length > 0) {
      previousBeforeReset = {
        jobPosition: state.jobPosition,
        isDemo: state.isDemo,
        factors: state.factors.map((factor) => ({ ...factor })),
      };
    }
    state = { jobPosition: '', factors: [], isDemo: false };
    persist();
    renderAll();
    markUsed('reset');
  };

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
    button.addEventListener('click', clearAll);
  }

  root.querySelector<HTMLButtonElement>('[data-undo-reset]')?.addEventListener('click', () => {
    if (!previousBeforeReset) return;
    state = previousBeforeReset;
    previousBeforeReset = null;
    persist();
    renderAll();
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

  copyBtn.addEventListener('click', async () => {
    try {
      await copyTableToClipboard({
        jobPosition: state.jobPosition,
        factors: state.factors,
      });
      copyLabel.textContent = calculatorUi.copiedTable;
      copyBtn.classList.add('is-copied');
      track('risk_calculator_exported', { format: 'clipboard_table' });
    } catch {
      copyLabel.textContent = calculatorUi.copyFailed;
    }

    if (copyTimer !== undefined) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copyLabel.textContent = calculatorUi.copyTable;
      copyBtn.classList.remove('is-copied');
    }, 2400);
  });

  root.querySelector<HTMLButtonElement>('[data-print-report]')?.addEventListener('click', () => {
    track('risk_calculator_exported', { format: 'print' });
    window.print();
  });

  const fileSuffix = () => {
    const slug = slugifyFilenamePart(state.jobPosition);
    return slug ? `-${slug}` : '';
  };

  root
    .querySelector<HTMLButtonElement>('[data-download-factor-svg]')
    ?.addEventListener('click', () => {
      downloadSvg(currentFactorSvg, `niveluri-risc-incdpm${fileSuffix()}.svg`);
      track('risk_calculator_exported', { format: 'factor_svg' });
    });

  const bindPngDownload = (
    selector: string,
    getSvg: () => string,
    prefix: string,
    format: 'factor_png' | 'component_png'
  ) => {
    const button = root.querySelector<HTMLButtonElement>(selector);
    if (!button) return;
    let errorTimer: number | undefined;
    button.addEventListener('click', async () => {
      try {
        await downloadPngFromSvg(getSvg(), `${prefix}${fileSuffix()}.png`);
        track('risk_calculator_exported', { format });
      } catch {
        button.textContent = calculatorUi.downloadPngFailed;
        if (errorTimer !== undefined) window.clearTimeout(errorTimer);
        errorTimer = window.setTimeout(() => {
          button.textContent = calculatorUi.downloadPng;
        }, 2600);
      }
    });
  };

  bindPngDownload(
    '[data-download-factor-png]',
    () => currentFactorSvg,
    'niveluri-risc-incdpm',
    'factor_png'
  );

  root
    .querySelector<HTMLButtonElement>('[data-download-component-svg]')
    ?.addEventListener('click', () => {
      downloadSvg(currentComponentSvg, `pondere-componente-incdpm${fileSuffix()}.svg`);
      track('risk_calculator_exported', { format: 'component_svg' });
    });

  bindPngDownload(
    '[data-download-component-png]',
    () => currentComponentSvg,
    'pondere-componente-incdpm',
    'component_png'
  );

  renderAll();
}
