import { track } from '../../lib/analytics';
import { findFeedbackDialog, mountFreeToolFeedback } from '../../lib/free-tool-feedback';
import { addMonths, maintenance, needsWeighing, todayInRomania } from './maintenance';
import { estimate, type Report } from './model';
import { loadDraft, saveDraft } from './storage';

const lawUrls: Record<string, string> = {
  '262/2010': 'https://legislatie.juridice.ro/act/59740e2d4ad7',
  '135/2023': 'https://legislatie.just.ro/Public/DetaliiDocumentAfis/274214',
  '187/2010': 'https://legislatie.just.ro/Public/DetaliiDocument/121923',
  '163/2007': 'https://legislatie.just.ro/Public/DetaliiDocument/80731',
  '118/1-2025': 'https://legislatie.juridice.ro/act/407af2d188d3',
};

function example(count: boolean) {
  const data = new FormData();
  const today = todayInRomania();
  const month = today.slice(0, 7);
  const values: Record<string, string> = count
    ? {
        kind: 'office',
        building: 'alone',
        project: 'no',
        storage: 'yes',
        inventory: 'yes',
        qualified: 'on',
        confirmed: 'on',
        solid: 'on',
        electric: 'on',
        sensitive: 'on',
        voltage: 'low',
        special: 'no',
      }
    : {
        agent: 'co2',
        used: 'no',
        clear: 'on',
        made: addMonths(month, -69),
        warranty: addMonths(month, -33),
        checked: today,
        weighed: addMonths(today, -4),
        verified: addMonths(month, -8),
        refilled: addMonths(month, -31),
        valid: addMonths(month, 8),
        operation: 'verify',
        label: addMonths(month, 6),
      };
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  if (count)
    for (const [name, area, num] of [
      ['Parter', '180', '1'],
      ['Etajul 1', '160', '2'],
    ]) {
      data.append('floor', name);
      data.append('area', area);
      data.append('count', num);
    }
  return data;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function paint(panel: HTMLElement, report: Report) {
  const banner = panel.querySelector<HTMLElement>('.ex-headline')!;
  banner.classList.toggle('warn', report.warning);
  banner.querySelector('small')!.textContent = report.label;
  banner.querySelector('h2')!.textContent = report.title;
  banner.querySelector('p')!.textContent = report.summary;
  const result = panel.querySelector<HTMLElement>('.ex-details')!;
  result.replaceChildren();
  if (report.rows.length) {
    const table = el('table');
    const [headers, ...rows] = report.rows;
    const tr = table.createTHead().insertRow();
    for (const name of headers) tr.append(el('th', name));
    const body = table.createTBody();
    for (const row of rows) {
      const line = body.insertRow();
      for (const value of row) line.insertCell().textContent = value;
    }
    result.append(table);
  }
  for (const text of report.details) result.append(el('p', text));
  if (report.agents.length) result.append(el('h3', 'Exemple de stingătoare compatibile'));
  for (const agent of report.agents) {
    const line = el('div'),
      detail = el('div');
    line.className = 'agent';
    detail.append(el('strong', agent.risk), el('p', agent.description));
    line.append(el('b', agent.badge), detail);
    result.append(line);
  }
  for (const text of report.notes) {
    const note = el('p', text);
    note.className = 'notice';
    result.append(note);
  }
  for (const text of report.sources) {
    const link = el('a', text + ' ↗');
    const url = Object.entries(lawUrls).find(([key]) => text.includes(key))?.[1];
    if (url) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    result.append(link);
  }
  const label = report.warning ? 'rezultatul' : panel.id === 'necesar' ? 'estimarea' : 'termenele';
  panel.querySelector('[data-pdf] span')!.textContent = 'Descarcă PDF cu ' + label;
  panel.querySelector('[data-print] span')!.textContent = 'Tipărește ' + label;
  panel.querySelector<HTMLElement>('[data-warning]')!.hidden =
    !report.warning && !(panel.id === 'verificari' && report.notes.length);
}

function mountPanel(panel: HTMLElement) {
  const form = panel.querySelector('form')!;
  const count = panel.id === 'necesar',
    tab = panel.id;
  const list = form.querySelector<HTMLElement>('[data-spaces]');
  const add = form.querySelector<HTMLButtonElement>('[data-add]');
  const check = (name: string) =>
    form.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
  const button = panel.querySelector<HTMLButtonElement>('[data-pdf]')!;
  const error = panel.querySelector<HTMLElement>('[data-error]')!;
  const hint = panel.querySelector<HTMLElement>('[data-example]')!;
  let demo = false;
  let tracked = false;
  function append() {
    if (!list || list.childElementCount >= 50) return;
    const index = list.childElementCount;
    list.append(form.querySelector('template')!.content.cloneNode(true));
    list.lastElementChild!.querySelector('select')!.selectedIndex = index;
  }
  function fill(data: FormData) {
    form.reset();
    list?.replaceChildren();
    if (list)
      for (let i = 0; i < Math.max(1, Math.min(50, data.getAll('area').length)); i++) append();
    const offsets = new Map<string, number>();
    for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'input,select'
    )) {
      const name = input.name;
      const offset = offsets.get(name) ?? 0;
      const value = data.getAll(name)[offset];
      if (
        input instanceof HTMLInputElement &&
        (input.type === 'checkbox' || input.type === 'radio')
      ) {
        input.checked = value === input.value;
      } else {
        offsets.set(name, offset + 1);
        if (typeof value === 'string') input.value = value;
      }
    }
  }
  let current: { date: string; report: Report } | undefined;
  function update(reason: 'edit' | 'refresh') {
    const today = todayInRomania();
    if (reason === 'refresh' && current?.date === today) return current.report;

    const value = (key: string) =>
      form.querySelector<HTMLInputElement>(
        'input[name="' + key + '"]:checked,select[name="' + key + '"]'
      )?.value ?? '';
    const kind = value('kind'),
      shop = kind === 'shop',
      office = kind === 'office',
      activity = value('activity');
    const eligibleActivity = activity === 'retail' || activity === 'food';
    const allowed =
      value('project') === 'no' &&
      (office || (shop && eligibleActivity && value('levels') === 'one'));
    const show: Record<string, boolean> = count
      ? {
          premises: office || shop,
          shop,
          office,
          retail: shop && value('project') === 'no' && eligibleActivity,
          areas: allowed,
          risks: allowed,
          existing: value('inventory') === 'yes',
          voltage: check('electric').checked,
          examples: value('special') !== 'yes',
          extra: value('special') === 'yes',
        }
      : {
          condition: value('used') === 'no',
          dates: check('clear').checked,
          gauge: check('gauge').checked,
          weigh: needsWeighing(value('agent')),
        };
    for (const group of form.querySelectorAll<HTMLElement>('[data-if]')) {
      const hidden = !show[group.dataset.if!];
      group.hidden = hidden;
      if (group instanceof HTMLFieldSetElement) group.disabled = hidden;
      else
        group
          .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')
          .forEach((input) => (input.disabled = hidden));
    }
    if (list && add) {
      add.disabled = list.childElementCount >= 50;
      list.querySelectorAll<HTMLElement>('.space').forEach((row, i) => {
        const hidden = shop && i > 0;
        row.hidden = hidden;
        if (hidden)
          row
            .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')
            .forEach((input) => (input.disabled = true));
        else row.querySelector<HTMLInputElement>('[name=area]')!.disabled = false;
        row.querySelector<HTMLButtonElement>('button')!.hidden =
          shop || list.childElementCount === 1;
      });
    }
    const data = new FormData(form);
    if (reason === 'edit') {
      if (demo) data.set('example', '1');
      saveDraft(tab, data);
    }
    const report = count ? estimate(data) : maintenance(data, today);
    if (demo) report.label = 'Exemplu · ' + report.label;
    panel.querySelector<HTMLElement>('.report')!.dataset.date = today
      .split('-')
      .reverse()
      .join('.');
    paint(panel, report);
    hint.textContent = demo
      ? 'Exemplu. Apasă „Resetează” pentru un calcul nou.'
      : 'Rezultatul se actualizează pe loc.';
    error.hidden = true;
    current = { date: today, report };
    return report;
  }
  const saved = loadDraft(tab);
  demo = !saved || saved.has('example');
  fill(saved ?? example(count));
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (!tracked) {
      track('extinguisher_calculator_used', { tab });
      tracked = true;
    }
    if (target.name === 'kind' || target.name === 'agent') {
      demo = false;
      const fresh = new FormData();
      fresh.set(target.name, target.value);
      fill(fresh);
    } else if (count) {
      if (['storage', 'area'].includes(target.name)) check('confirmed').checked = false;
      if (target.name === 'inventory') check('qualified').checked = false;
    } else {
      if (target.name === 'clear')
        for (const key of ['seal', 'pressure', 'underweight', 'damage']) check(key).checked = false;
      if (['seal', 'pressure', 'underweight', 'damage', 'gauge', 'used'].includes(target.name))
        check('clear').checked = false;
      if (target.name === 'gauge') check('pressure').checked = false;
    }
    update('edit');
  });
  add?.addEventListener('click', () => {
    append();
    check('confirmed').checked = false;
    update('edit');
    list?.lastElementChild?.querySelector('select')?.focus();
  });
  list?.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('[data-remove]')) return;
    e.target.closest('.space')?.remove();
    check('confirmed').checked = false;
    update('edit');
    add?.focus();
  });
  panel.querySelector('[data-reset]')!.addEventListener('click', () => {
    demo = false;
    fill(new FormData());
    update('edit');
  });
  panel.querySelector('[data-demo]')!.addEventListener('click', () => {
    demo = true;
    fill(example(count));
    update('edit');
  });
  panel.querySelector('[data-print]')!.addEventListener('click', () => {
    update('refresh');
    track('extinguisher_calculator_exported', { tab, format: 'print' });
    window.print();
  });
  return {
    update,
    async download() {
      const report = update('refresh');
      error.hidden = true;
      button.disabled = true;
      try {
        const { download } = await import('./pdf');
        await download(report, count);
        track('extinguisher_calculator_exported', { tab, format: 'pdf' });
        return true;
      } catch {
        error.hidden = false;
        return false;
      } finally {
        button.disabled = false;
      }
    },
  };
}

export function mount(root: HTMLElement) {
  const dialog = findFeedbackDialog('extinguisher_calculator');
  const feedback = dialog ? mountFreeToolFeedback(dialog) : null;
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  const panels = buttons.map((button) =>
    document.getElementById(button.getAttribute('aria-controls')!)!
  );
  const controllers: ReturnType<typeof mountPanel>[] = [];
  function activate(index: number) {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      buttons[i].setAttribute('aria-selected', String(index === i));
      buttons[i].tabIndex = i === index ? 0 : -1;
    });
    controllers[index] ??= mountPanel(panels[index]);
    controllers[index].update('refresh');
  }
  buttons.forEach((button, index) => {
    const panel = panels[index];
    button.addEventListener('click', () => activate(index));
    button.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - index;
      activate(next);
      buttons[next].focus();
    });
    panel.querySelector('[data-pdf]')!.addEventListener('click', async () => {
      if (await controllers[index].download())
        feedback?.schedulePostExport('download_pdf', { tab: panel.id });
    });
  });
  root.querySelector('[data-feedback]')?.addEventListener('click', () => feedback?.openManual());
  activate(location.hash === '#verificari' ? 1 : 0);
}
