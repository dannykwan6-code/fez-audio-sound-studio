import * as THREE from 'three';
import {
  CATEGORY_TO_CHANNEL,
  attenuationGain,
  stereoPan,
  type SpatialVoice,
} from '../lib/index';
import type { StudioStore } from './store';
import type { Panel } from './panel-library';
import { button, el, sliderRow } from './ui-helpers';

interface SpatialSource {
  id: number;
  clipId: string;
  x: number;
  z: number;
  volume: number;
  voice: SpatialVoice | null;
  mesh: THREE.Mesh;
  label: THREE.Sprite;
}

const SOURCE_COLORS = [0x38bdf8, 0x2dd4bf, 0xfbbf24, 0xf472b6, 0xa78bfa, 0x34d399];

function makeLabel(text: string, color = '#e2e8f0'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,17,28,0.75)';
  ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 42, 248);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(6.2, 1.55, 1);
  return sprite;
}

export function createSpatialPanel(store: StudioStore, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-spatial';
  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Spatial Audio Playground'));
  card.append(
    el(
      'p',
      'hint',
      'PREVIEW SIMULATION ONLY — this is a listening sandbox, not the in-game audio implementation. ' +
        'Real Web Audio PannerNodes (HRTF) do the spatialization; drag the listener (white) and sources on the ground plane. ' +
        'Listener faces −Z (arrow). Readouts use the same distance-model math as the PannerNode spec.',
    ),
  );

  const wrap = el('div', 'spatial-wrap');
  const canvasBox = el('div', 'spatial-canvas-box');
  canvasBox.id = 'spatial-canvas-box';
  const side = el('div');
  wrap.append(canvasBox, side);
  card.append(wrap);
  root.append(card);

  // ---- Three.js scene ----
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  canvasBox.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1626);
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 200);
  camera.position.set(0, 23, 24);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
  dirLight.position.set(10, 20, 8);
  scene.add(dirLight);
  const grid = new THREE.GridHelper(44, 44, 0x3b82c4, 0x24405f);
  scene.add(grid);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 44),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const listener = { x: 0, z: 6 };
  const listenerMesh = new THREE.Group();
  const listenerBody = new THREE.Mesh(
    new THREE.ConeGeometry(1.15, 2.8, 24),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
  );
  listenerBody.rotation.x = -Math.PI / 2; // cone tip toward -Z
  listenerBody.position.y = 1;
  const listenerLabel = makeLabel('LISTENER');
  listenerLabel.position.y = 2.8;
  listenerMesh.add(listenerBody, listenerLabel);
  listenerMesh.position.set(listener.x, 0, listener.z);
  scene.add(listenerMesh);

  const sources: SpatialSource[] = [];
  let sourceCounter = 0;

  function applySpatialSettings(): void {
    const s = store.spatial;
    for (const source of sources) {
      if (!source.voice) continue;
      source.voice.panner.refDistance = s.refDistance;
      source.voice.panner.maxDistance = s.maxDistance;
      source.voice.panner.rolloffFactor = s.rolloffFactor;
      source.voice.panner.distanceModel = s.distanceModel;
    }
    store.persist();
    renderSourceList();
  }

  function addSource(clipId: string, x: number, z: number): SpatialSource | null {
    const clip = store.clipById(clipId);
    if (!clip) return null;
    void store.engine.resume();
    const voice = store.engine.createSpatialSource(clipId, CATEGORY_TO_CHANNEL[clip.category]);
    const color = SOURCE_COLORS[sourceCounter % SOURCE_COLORS.length]!;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 28, 20),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }),
    );
    mesh.position.set(x, 1, z);
    const label = makeLabel(clip.name.slice(0, 18), '#bae6fd');
    label.position.set(x, 2.7, z);
    scene.add(mesh, label);
    const source: SpatialSource = { id: ++sourceCounter, clipId, x, z, volume: 0.9, voice, mesh, label };
    if (voice) {
      voice.gain.gain.value = source.volume;
      voice.setPosition(x, 1, z);
    }
    sources.push(source);
    applySpatialSettings();
    store.addLog('play', `Spatial source added: "${clip.name}" at (${x}, ${z}) looping through PannerNode`);
    return source;
  }

  function removeSource(source: SpatialSource): void {
    source.voice?.stop();
    scene.remove(source.mesh, source.label);
    const idx = sources.indexOf(source);
    if (idx >= 0) sources.splice(idx, 1);
    renderSourceList();
  }

  function moveSource(source: SpatialSource, x: number, z: number): void {
    source.x = Math.max(-21, Math.min(21, x));
    source.z = Math.max(-21, Math.min(21, z));
    source.mesh.position.set(source.x, 1, source.z);
    source.label.position.set(source.x, 2.7, source.z);
    source.voice?.setPosition(source.x, 1, source.z);
    renderSourceList();
  }

  function moveListener(x: number, z: number): void {
    listener.x = Math.max(-21, Math.min(21, x));
    listener.z = Math.max(-21, Math.min(21, z));
    listenerMesh.position.set(listener.x, 0, listener.z);
    store.engine.setListenerPosition(listener.x, 1, listener.z);
    renderSourceList();
  }

  // ---- side controls ----
  side.append(el('h3', undefined, 'Add source'));
  const addRow = el('div', 'toolbar');
  const clipSelect = el('select', 'select');
  clipSelect.id = 'spatial-clip-select';
  const addBtn = button('+ Add looping source', 'btn primary', () => {
    if (clipSelect.value) addSource(clipSelect.value, (Math.random() * 16 - 8) | 0, -6);
  });
  addBtn.id = 'spatial-add-source';
  const stopAllBtn = button('Stop all sources', 'btn danger', () => {
    while (sources.length) removeSource(sources[0]!);
    toast('All spatial sources stopped');
  });
  addRow.append(clipSelect, addBtn, stopAllBtn);
  side.append(addRow);

  side.append(el('h3', undefined, 'Distance model'));
  const refRow = sliderRow('Min distance (ref)', 0.5, 10, 0.1, store.spatial.refDistance, (v) => `${v.toFixed(1)} m`, (v) => {
    store.spatial.refDistance = v;
    if (store.spatial.maxDistance <= v) store.spatial.maxDistance = v + 1;
    applySpatialSettings();
  });
  refRow.input.id = 'spatial-ref-distance';
  const maxRow = sliderRow('Max distance', 5, 80, 1, store.spatial.maxDistance, (v) => `${v.toFixed(0)} m`, (v) => {
    store.spatial.maxDistance = Math.max(v, store.spatial.refDistance + 1);
    applySpatialSettings();
  });
  maxRow.input.id = 'spatial-max-distance';
  const rollRow = sliderRow('Volume falloff (rolloff)', 0, 3, 0.05, store.spatial.rolloffFactor, (v) => v.toFixed(2), (v) => {
    store.spatial.rolloffFactor = v;
    applySpatialSettings();
  });
  rollRow.input.id = 'spatial-rolloff';
  const modelRow = el('label', 'slider-row');
  modelRow.append(el('span', 'slider-label', 'Distance model'));
  const modelSelect = el('select', 'select');
  modelSelect.id = 'spatial-distance-model';
  for (const m of ['inverse', 'linear', 'exponential'] as const) {
    const o = el('option', undefined, m);
    o.value = m;
    modelSelect.append(o);
  }
  modelSelect.value = store.spatial.distanceModel;
  modelSelect.addEventListener('change', () => {
    store.spatial.distanceModel = modelSelect.value as typeof store.spatial.distanceModel;
    applySpatialSettings();
  });
  modelRow.append(modelSelect);
  side.append(refRow.root, maxRow.root, rollRow.root, modelRow);

  side.append(el('h3', undefined, 'Listener & sources'));
  const listenerReadout = el('div', 'source-row');
  listenerReadout.id = 'spatial-listener-readout';
  side.append(listenerReadout);
  const sourceList = el('div');
  sourceList.id = 'spatial-source-list';
  side.append(sourceList);

  function readoutFor(source: SpatialSource): { distance: number; gain: number; pan: number } {
    const distance = Math.hypot(source.x - listener.x, source.z - listener.z);
    const s = store.spatial;
    return {
      distance,
      gain: attenuationGain(distance, s.refDistance, s.maxDistance, s.rolloffFactor, s.distanceModel),
      pan: stereoPan(listener, source),
    };
  }

  function renderSourceList(): void {
    listenerReadout.replaceChildren(
      el('div', undefined, `Listener at (${listener.x.toFixed(1)}, ${listener.z.toFixed(1)}) facing −Z — drag to move`),
    );
    sourceList.replaceChildren();
    if (sources.length === 0) {
      sourceList.append(el('p', 'hint', 'No sources yet. Add one above — ambient wind and music loop well.'));
    }
    for (const source of sources) {
      const clip = store.clipById(source.clipId);
      const r = readoutFor(source);
      const row = el('div', 'source-row');
      row.dataset.sourceId = String(source.id);
      const title = el('div', undefined, `${clip?.name ?? source.clipId} @ (${source.x.toFixed(1)}, ${source.z.toFixed(1)})`);
      title.style.fontWeight = '700';
      const readout = el(
        'div',
        'readout',
        `distance ${r.distance.toFixed(2)} m · attenuation gain ${r.gain.toFixed(3)} · pan ${r.pan >= 0 ? 'R' : 'L'} ${Math.abs(r.pan).toFixed(2)}`,
      );
      readout.dataset.readoutFor = String(source.id);
      const posRow = el('div', 'toolbar');
      const xInput = el('input', 'num-input');
      xInput.type = 'number';
      xInput.step = '0.5';
      xInput.value = String(source.x);
      xInput.title = 'X position';
      xInput.dataset.posXFor = String(source.id);
      const zInput = el('input', 'num-input');
      zInput.type = 'number';
      zInput.step = '0.5';
      zInput.value = String(source.z);
      zInput.title = 'Z position';
      zInput.dataset.posZFor = String(source.id);
      const applyPos = () => moveSource(source, Number(xInput.value) || 0, Number(zInput.value) || 0);
      xInput.addEventListener('change', applyPos);
      zInput.addEventListener('change', applyPos);
      const volRow = sliderRow('Volume', 0, 1.5, 0.01, source.volume, (v) => v.toFixed(2), (v) => {
        source.volume = v;
        if (source.voice) source.voice.gain.gain.setTargetAtTime(v, store.engine.ctx.currentTime, 0.02);
      });
      const removeBtn = button('Remove', 'btn small danger', () => removeSource(source));
      posRow.append(el('span', 'hint', 'x'), xInput, el('span', 'hint', 'z'), zInput, removeBtn);
      row.append(title, readout, posRow, volRow.root);
      sourceList.append(row);
    }
  }

  function refreshClipSelect(): void {
    const previous = clipSelect.value;
    clipSelect.replaceChildren();
    for (const clip of store.clips) {
      const o = el('option', undefined, clip.name);
      o.value = clip.id;
      clipSelect.append(o);
    }
    clipSelect.value = store.clipById(previous) ? previous : 'sample-ambient-wind';
  }
  refreshClipSelect();
  store.subscribe(refreshClipSelect);
  renderSourceList();
  moveListener(listener.x, listener.z);

  // ---- dragging ----
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let dragging: { kind: 'listener' } | { kind: 'source'; source: SpatialSource } | null = null;

  function pointerToGround(e: PointerEvent): THREE.Vector3 | null {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(ground);
    return hits[0]?.point ?? null;
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const targets: THREE.Object3D[] = [listenerBody, ...sources.map((s) => s.mesh)];
    const hits = raycaster.intersectObjects(targets);
    const hit = hits[0]?.object;
    if (!hit) return;
    if (hit === listenerBody) dragging = { kind: 'listener' };
    else {
      const source = sources.find((s) => s.mesh === hit);
      if (source) dragging = { kind: 'source', source };
    }
    if (dragging) renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const point = pointerToGround(e);
    if (!point) return;
    if (dragging.kind === 'listener') moveListener(point.x, point.z);
    else moveSource(dragging.source, point.x, point.z);
  });
  const endDrag = () => {
    dragging = null;
  };
  renderer.domElement.addEventListener('pointerup', endDrag);
  renderer.domElement.addEventListener('pointercancel', endDrag);

  function resize(): void {
    const w = canvasBox.clientWidth || 640;
    const h = 440;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let visible = false;
  return {
    root,
    onShow: () => {
      visible = true;
      resize();
      refreshClipSelect();
      renderSourceList();
    },
    tick: () => {
      if (!visible || !root.classList.contains('active')) return;
      // Gentle pulse so sources read as "playing".
      const t = performance.now() / 1000;
      for (const source of sources) {
        const s = 1 + 0.08 * Math.sin(t * 4 + source.id);
        source.mesh.scale.setScalar(s);
      }
      renderer.render(scene, camera);
    },
    // Verification hooks (same code paths as drag / numeric inputs).
    ...({
      spatialApi: {
        addSource: (clipId: string, x: number, z: number) => addSource(clipId, x, z)?.id ?? null,
        moveSourceById: (id: number, x: number, z: number) => {
          const source = sources.find((s) => s.id === id);
          if (source) moveSource(source, x, z);
          return !!source;
        },
        moveListener,
        readoutById: (id: number) => {
          const source = sources.find((s) => s.id === id);
          return source ? readoutFor(source) : null;
        },
        sourceCount: () => sources.length,
      },
    } as object),
  } as Panel;
}
