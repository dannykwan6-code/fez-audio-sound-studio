import {
  GAME_EVENTS,
  MIXER_CHANNELS,
  type GameEventName,
} from '../lib/index';
import type { StudioStore } from './store';
import type { Panel } from './panel-library';
import { button, downloadBlob, el } from './ui-helpers';

const SIM_SEQUENCE: { event: GameEventName; delayMs: number }[] = [
  { event: 'match_start', delayMs: 0 },
  { event: 'character_walk', delayMs: 900 },
  { event: 'character_walk', delayMs: 450 },
  { event: 'character_walk', delayMs: 450 },
  { event: 'character_attack', delayMs: 600 },
  { event: 'skill_start', delayMs: 500 },
  { event: 'attack_active', delayMs: 700 },
  { event: 'hit_confirmed', delayMs: 350 },
  { event: 'hit_confirmed', delayMs: 60 }, // rapid repeat — cooldown demo
  { event: 'character_hurt', delayMs: 500 },
  { event: 'character_knockdown', delayMs: 600 },
  { event: 'character_getup', delayMs: 900 },
  { event: 'skill_recovery', delayMs: 500 },
  { event: 'skill_finished', delayMs: 600 },
  { event: 'match_end', delayMs: 900 },
];

export function createEventsPanel(store: StudioStore, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-events';

  const banner = el(
    'div',
    'boundary-banner',
    '⚠ Presentation-only boundary: audio events react to game events — they must NEVER control damage, hit detection, ' +
      'skill validity, or combat outcomes. The game decides what happened; this studio only decides what it sounds like.',
  );
  root.append(banner);

  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Audio Event Studio'));
  card.append(
    el(
      'p',
      'hint',
      'Assign clips to game events. Multiple clips per event = random pick per trigger. ' +
        'Cooldown blocks retriggering too soon (boundary: exactly at cooldown expiry is allowed). Pitch variation is ±% random per trigger.',
    ),
  );

  const toolbar = el('div', 'toolbar');
  const simBtn = button('▶ Simulate match sequence', 'btn primary', runSimulation);
  simBtn.id = 'simulate-sequence';
  const exportBtn = button('⬇ Export event config JSON', 'btn', () => {
    const payload = {
      format: 'muse11-event-config',
      version: 1,
      note: 'Audio presentation events only. Never use to drive damage, hit detection, or combat outcomes.',
      events: store.events.getAllAssignments(),
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'fez-audio-events.json');
    store.addLog('export', 'Exported event config JSON (15 events)');
    toast('Event config exported');
  });
  exportBtn.id = 'export-events';
  toolbar.append(simBtn, exportBtn);
  card.append(toolbar);

  const tableWrap = el('div');
  tableWrap.style.overflowX = 'auto';
  const table = el('table', 'events');
  table.id = 'events-table';
  const thead = el('thead');
  const headRow = el('tr');
  for (const h of ['Game event', 'Assigned clips', 'Add clip', 'Volume', 'Pitch ×', 'Pitch var ±%', 'Cooldown ms', 'Channel', 'Preview']) {
    headRow.append(el('th', undefined, h));
  }
  thead.append(headRow);
  const tbody = el('tbody');
  table.append(thead, tbody);
  tableWrap.append(table);
  card.append(tableWrap);
  root.append(card);

  const logCard = el('div', 'card');
  logCard.append(el('h2', undefined, 'Event / studio log'));
  const logBox = el('div', 'log-box');
  logBox.id = 'studio-log';
  logCard.append(logBox);
  root.append(logCard);

  let simTimers: number[] = [];
  function runSimulation(): void {
    for (const t of simTimers) window.clearTimeout(t);
    simTimers = [];
    store.events.resetCooldowns();
    store.addLog('info', '— Simulation started (simulated game event source; audio is presentation only) —');
    let at = 0;
    for (const step of SIM_SEQUENCE) {
      at += step.delayMs;
      simTimers.push(window.setTimeout(() => store.events.trigger(step.event), at));
    }
    simTimers.push(window.setTimeout(() => store.addLog('info', '— Simulation finished —'), at + 400));
  }

  function numInput(value: number, min: number, max: number, step: number, onChange: (v: number) => void, id?: string): HTMLInputElement {
    const input = el('input', 'num-input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    if (id) input.id = id;
    input.addEventListener('change', () => {
      const v = Number(input.value);
      if (Number.isFinite(v)) onChange(v);
    });
    return input;
  }

  function renderTable(): void {
    tbody.replaceChildren();
    for (const event of GAME_EVENTS) {
      const a = store.events.getAssignment(event);
      const row = el('tr');
      row.dataset.event = event;
      row.append(el('td', 'event-name', event));

      const assignCell = el('td', 'assign-cell');
      if (a.clipIds.length === 0) assignCell.append(el('span', 'hint', '(none)'));
      for (const clipId of a.clipIds) {
        const clip = store.clipById(clipId);
        const chip = el('span', 'assign-chip', clip?.name ?? clipId);
        const x = button('×', '', () => {
          store.events.unassignClip(event, clipId);
          store.persist();
          renderTable();
        }, 'Unassign');
        chip.append(x);
        assignCell.append(chip);
      }
      row.append(assignCell);

      const addCell = el('td');
      const addSelect = el('select', 'select');
      addSelect.dataset.addClipFor = event;
      const placeholder = el('option', undefined, '+ assign…');
      placeholder.value = '';
      addSelect.append(placeholder);
      for (const clip of store.clips) {
        if (a.clipIds.includes(clip.id)) continue;
        const o = el('option', undefined, clip.name);
        o.value = clip.id;
        addSelect.append(o);
      }
      addSelect.addEventListener('change', () => {
        if (addSelect.value) {
          store.events.assignClip(event, addSelect.value);
          store.persist();
          renderTable();
        }
      });
      addCell.append(addSelect);
      row.append(addCell);

      const update = (patch: Partial<typeof a>) => {
        store.events.setAssignment({ ...store.events.getAssignment(event), ...patch });
        store.persist();
      };
      const volCell = el('td');
      volCell.append(numInput(a.volume, 0, 2, 0.05, (v) => update({ volume: v }), `event-volume-${event}`));
      const pitchCell = el('td');
      pitchCell.append(numInput(a.pitch, 0.25, 4, 0.05, (v) => update({ pitch: v }), `event-pitch-${event}`));
      const varCell = el('td');
      varCell.append(numInput(Math.round(a.pitchVariation * 100), 0, 50, 1, (v) => update({ pitchVariation: v / 100 }), `event-var-${event}`));
      const cdCell = el('td');
      cdCell.append(numInput(a.cooldownMs, 0, 60000, 10, (v) => update({ cooldownMs: v }), `event-cooldown-${event}`));
      row.append(volCell, pitchCell, varCell, cdCell);

      const chanCell = el('td');
      const chanSelect = el('select', 'select');
      for (const ch of MIXER_CHANNELS) {
        if (ch === 'master') continue;
        const o = el('option', undefined, ch);
        o.value = ch;
        chanSelect.append(o);
      }
      chanSelect.value = a.channel;
      chanSelect.addEventListener('change', () => update({ channel: chanSelect.value as typeof a.channel }));
      chanCell.append(chanSelect);
      row.append(chanCell);

      const previewCell = el('td');
      const previewBtn = button('▶ Trigger', 'btn small primary', () => {
        void store.engine.resume();
        store.events.trigger(event);
      });
      previewBtn.dataset.triggerEvent = event;
      previewCell.append(previewBtn);
      row.append(previewCell);

      tbody.append(row);
    }
  }

  function renderLog(): void {
    logBox.replaceChildren();
    for (const entry of store.log) {
      const line = el('div');
      line.append(el('span', 't', entry.time), el('span', `log-${entry.kind}`, entry.text));
      logBox.append(line);
    }
  }

  store.subscribe(() => {
    renderLog();
  });
  renderTable();
  renderLog();

  return {
    root,
    onShow: () => {
      renderTable();
      renderLog();
    },
  };
}
