/*
 * Component builder: draw your own symbol, place pins, save it to your library.
 * Copyright (C) 2026 LoomWright contributors. SPDX-License-Identifier: AGPL-3.0-or-later
 */
(function () {
  'use strict';
  const L = window.Loom;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = L.esc;
  const t = (x) => (window.LoomI18n ? window.LoomI18n.t(x) : x);
  const T = (x) => esc(t(x));
  const root = $('#builder');
  const S5 = (v) => Math.round(v / 5) * 5;
  const S10 = (v) => Math.round(v / 10) * 10;
  const TOOLS = [
    ['select', 'Select and move', 'V'], ['line', 'Line', 'L'], ['rect', 'Rectangle', 'B'], ['circle', 'Circle', 'C'], ['text', 'Text', 'T'], ['pin', 'Pin (connection point)', 'P'],
  ];

  let comp, tool = 'select', selected = null, drag = null, temp = null, editingId = null, history = [], savedPins = [], armedSave = '';

  function blank() {
    return { id: L.uid('c_'), name: 'New component', prefix: 'U', sub: '', props: [], w: 80, h: 60, pins: [], shapes: [{ t: 'rect', x: 10, y: 0, width: 60, h: 60, rx: 4 }] };
  }
  function fromDef(def) {
    const c = JSON.parse(JSON.stringify(def));
    if (c.gen) delete c.gen;
    return c;
  }
  function fromLibrary(type) {
    const d = L.LIBRARY[type];
    const r = L.resolved({ customParts: [] }, { type, props: {} });
    return { id: L.uid('c_'), name: d.name + ' (custom)', prefix: d.prefix || 'U', sub: d.sub || '', props: JSON.parse(JSON.stringify(d.props || [])).map(({ k, l, d: dd }) => ({ k, l, d: dd })), w: r.w, h: r.h, pins: JSON.parse(JSON.stringify(r.pins)), shapes: JSON.parse(JSON.stringify(r.shapes)) };
  }
  const defaults = () => { const o = {}; (comp.props || []).forEach((p) => { o[p.k] = p.d; }); return o; };
  function remember() { history.push(JSON.stringify(comp)); if (history.length > 100) history.shift(); }

  function open(def) {
    editingId = def && def.custom ? def.id : null;
    comp = def ? (def.custom ? fromDef(def) : fromLibrary(def.id)) : blank();
    // remember each pin's id as saved, so a renamed pin keeps its wires (see toDef)
    if (editingId) comp.pins.forEach((p) => { p._was = String(p.id); });
    savedPins = editingId ? comp.pins.map((p) => String(p.id)) : [];
    tool = 'select'; selected = null; history = [];
    root.innerHTML = shell();
    root.hidden = false;
    wire();
    renderAll();
    root.focus({ preventScroll: true });
  }
  function close() { root.hidden = true; root.innerHTML = ''; }

  function shell() {
    const libOpts = Object.values(L.LIBRARY).map((d) => `<option value="${d.id}">${T(d.cat)}: ${T(d.name)}</option>`).join('');
    return `
    <div class="b-head">
      <h2>${T('Component builder')}</h2>
      <button class="btn" id="b-undo">${T('Undo')}</button>
      ${editingId ? `<button class="btn danger" id="b-delete">${T('Delete from library')}</button>` : ''}
      <button class="btn" id="b-cancel">${T('Cancel')}</button>
      <button class="btn" id="b-save">${T('Save to my components')}</button>
      <button class="btn primary" id="b-place">${T('Save and place')}</button>
    </div>
    <div class="b-main">
      <div class="panel b-tools">
        ${TOOLS.map(([id, name, key]) => `<button class="btn" data-tool="${id}" title="${T(name)} (${key})">${T(name)}</button>`).join('')}
        <hr style="border:0;border-top:1px solid var(--line);width:100%">
        <label class="fld"><span>${T('Start from a library symbol')}</span><select id="b-from"><option value="">${T('Choose…')}</option>${libOpts}</select></label>
        <button class="btn danger" id="b-clear">${T('Clear drawing')}</button>
        <p class="muted" style="font-size:11.5px;margin:4px 0 0">${T('Pins snap to a 10-unit grid so wires line up. Shapes snap to 5. Text can show a field, for example {rating}.')}</p>
      </div>
      <div class="b-stage"><svg id="b-svg"></svg></div>
      <div class="panel b-side" id="b-side"></div>
    </div>`;
  }

  function wire() {
    $('#b-cancel').onclick = close;
    $('#b-undo').onclick = () => { if (history.length) { comp = JSON.parse(history.pop()); selected = null; renderAll(); } };
    $('#b-save').onclick = () => save(false);
    $('#b-place').onclick = () => save(true);
    if ($('#b-delete')) $('#b-delete').onclick = async (e) => {
      const b = e.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = t('Click again to delete'); b.classList.add('armed'); return; }
      await window.LoomEditor.deleteComponent(editingId); window.LoomEditor.toast(t('Component deleted')); close();
    };
    $('#b-from').onchange = (e) => { if (!e.target.value) return; remember(); const keepId = comp.id; comp = fromLibrary(e.target.value); comp.id = keepId; selected = null; e.target.value = ''; renderAll(); };
    $('#b-clear').onclick = () => { remember(); comp.shapes = []; comp.pins = []; selected = null; renderAll(); };
    root.querySelectorAll('[data-tool]').forEach((b) => { b.onclick = () => { tool = b.dataset.tool; renderAll(); }; });
    const svg = $('#b-svg');
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    root.addEventListener('keydown', key);
    $('#b-side').addEventListener('input', sideInput);
    $('#b-side').addEventListener('change', () => renderSide());
    $('#b-side').addEventListener('click', sideClick);
  }

  function key(e) {
    const tag = e.target.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); removeSelected(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('#b-undo').click(); return; }
    if (e.key === 'Escape') {
      // first Esc drops the tool or selection; on an idle builder it closes, unless there are changes to lose
      if (tool === 'select' && !temp && !selected) {
        if (!history.length) close(); else window.LoomEditor.toast(t('Unsaved changes: click Save, or Cancel to close without saving.'));
        return;
      }
      tool = 'select'; temp = null; selected = null; renderAll(); return;
    }
    const hit = TOOLS.find((x) => x[2].toLowerCase() === e.key.toLowerCase());
    if (hit && !e.ctrlKey && !e.metaKey) { tool = hit[0]; renderAll(); }
  }

  /* ----- geometry ----- */
  function pt(e) {
    const svg = $('#b-svg'), m = svg.getScreenCTM().inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, y: p.y };
  }
  function moveShape(s, dx, dy) {
    if (s.t === 'line') { s.x1 += dx; s.y1 += dy; s.x2 += dx; s.y2 += dy; }
    else if (s.t === 'rect' || s.t === 'text') { s.x += dx; s.y += dy; }
    else if (s.t === 'circle') { s.cx += dx; s.cy += dy; }
    else { s.tx = (s.tx || 0) + dx; s.ty = (s.ty || 0) + dy; }
  }

  function down(e) {
    const svg = $('#b-svg'); svg.setPointerCapture(e.pointerId); root.focus();
    const p = pt(e), x5 = S5(p.x), y5 = S5(p.y);
    if (tool === 'select') {
      const pinEl = e.target.closest('[data-bpin]'), shEl = e.target.closest('[data-bs]');
      if (pinEl) { selected = { kind: 'pin', i: +pinEl.dataset.bpin }; remember(); drag = { kind: 'pin', start: p, orig: { ...comp.pins[selected.i] }, moved: false }; }
      else if (shEl) { selected = { kind: 'shape', i: +shEl.dataset.bs }; remember(); drag = { kind: 'shape', start: p, orig: JSON.parse(JSON.stringify(comp.shapes[selected.i])), moved: false }; }
      else selected = null;
      renderAll(); return;
    }
    if (tool === 'pin') {
      remember();
      const x = Math.max(0, Math.min(comp.w, S10(p.x))), y = Math.max(0, Math.min(comp.h, S10(p.y)));
      let n = comp.pins.length + 1; while (comp.pins.some((q) => q.id === String(n))) n++;
      comp.pins.push({ id: String(n), x, y, n: String(n) });
      selected = { kind: 'pin', i: comp.pins.length - 1 };
      renderAll(); return;
    }
    if (tool === 'text') {
      remember();
      comp.shapes.push({ t: 'text', x: x5, y: y5, text: 'TEXT', size: 9, anchor: 'middle' });
      selected = { kind: 'shape', i: comp.shapes.length - 1 }; tool = 'select';
      renderAll();
      const f = $('#bs-text'); if (f) { f.focus(); f.select(); }
      return;
    }
    temp = { tool, a: { x: x5, y: y5 }, b: { x: x5, y: y5 } };
  }
  function move(e) {
    const p = pt(e);
    if (drag) {
      const dx = S5(p.x - drag.start.x), dy = S5(p.y - drag.start.y);
      if (drag.kind === 'pin') {
        const pn = comp.pins[selected.i];
        pn.x = Math.max(0, Math.min(comp.w, S10(drag.orig.x + (p.x - drag.start.x))));
        pn.y = Math.max(0, Math.min(comp.h, S10(drag.orig.y + (p.y - drag.start.y))));
      } else {
        const s = JSON.parse(JSON.stringify(drag.orig)); moveShape(s, dx, dy); comp.shapes[selected.i] = s;
      }
      drag.moved = true; renderCanvas(); return;
    }
    if (temp) { temp.b = { x: S5(p.x), y: S5(p.y) }; renderCanvas(); }
  }
  function up() {
    if (drag) { if (!drag.moved) history.pop(); drag = null; renderSide(); return; }
    if (!temp) return;
    const { a, b } = temp; temp = null;
    let s = null;
    if (tool === 'line' && (a.x !== b.x || a.y !== b.y)) s = { t: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    if (tool === 'rect' && a.x !== b.x && a.y !== b.y) s = { t: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y), rx: 0 };
    if (tool === 'circle') { const r = Math.round(Math.hypot(b.x - a.x, b.y - a.y)); if (r > 0) s = { t: 'circle', cx: a.x, cy: a.y, r }; }
    if (s) { remember(); comp.shapes.push(s); selected = { kind: 'shape', i: comp.shapes.length - 1 }; }
    renderAll();
  }
  function tempShape() {
    if (!temp) return null;
    const { a, b } = temp;
    if (temp.tool === 'line') return { t: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    if (temp.tool === 'rect') return { t: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y), fill: 'none' };
    if (temp.tool === 'circle') return { t: 'circle', cx: a.x, cy: a.y, r: Math.hypot(b.x - a.x, b.y - a.y), fill: 'none' };
    return null;
  }

  /* ----- rendering ----- */
  function renderAll() {
    root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
    renderCanvas(); renderSide();
  }
  function renderCanvas() {
    const svg = $('#b-svg'), m = 40, props = defaults();
    svg.setAttribute('viewBox', `${-m} ${-m} ${comp.w + m * 2} ${comp.h + m * 2}`);
    svg.style.cursor = tool === 'select' ? 'default' : 'crosshair';
    let s = `<defs><pattern id="bg5" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#f1f3f1" stroke-width=".4"/></pattern><pattern id="bg10" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="url(#bg5)"/><path d="M10 0H0V10" fill="none" stroke="#dfe4e0" stroke-width=".5"/></pattern></defs>`;
    s += `<rect x="${-m}" y="${-m}" width="${comp.w + m * 2}" height="${comp.h + m * 2}" fill="url(#bg10)"/>`;
    s += `<rect x="0" y="0" width="${comp.w}" height="${comp.h}" fill="none" stroke="#9fb3a8" stroke-width=".6" stroke-dasharray="3 2"/>`;
    s += `<text x="${comp.w / 2}" y="-8" font-size="4" text-anchor="middle" fill="#7d8b83" font-family="IBM Plex Mono, monospace">${comp.w} × ${comp.h}</text>`;
    comp.shapes.forEach((sh, i) => {
      const on = selected && selected.kind === 'shape' && selected.i === i;
      s += `<g data-bs="${i}" style="cursor:${tool === 'select' ? 'move' : 'inherit'}">${L.shapeSVG(sh, props)}${hitFor(sh)}</g>`;
      if (on) s += outlineFor(sh);
    });
    const ts = tempShape(); if (ts) s += `<g opacity=".6">${L.shapeSVG(ts, props)}</g>`;
    comp.pins.forEach((pn, i) => {
      const on = selected && selected.kind === 'pin' && selected.i === i;
      s += `<g data-bpin="${i}" style="cursor:${tool === 'select' ? 'move' : 'inherit'}"><circle cx="${pn.x}" cy="${pn.y}" r="5" fill="${on ? '#2f7dff' : '#e07b00'}" fill-opacity=".25" stroke="${on ? '#2f7dff' : '#e07b00'}" stroke-width="1.2"/><circle cx="${pn.x}" cy="${pn.y}" r="2.4" fill="#fff" stroke="#1d2320" stroke-width="1"/><text x="${pn.x}" y="${pn.y - 7}" font-size="6" text-anchor="middle" fill="#b85f00" font-family="IBM Plex Mono, monospace">${esc(pn.id)}</text></g>`;
    });
    svg.innerHTML = s;
  }
  function hitFor(sh) {
    if (sh.t === 'line') return `<line x1="${sh.x1}" y1="${sh.y1}" x2="${sh.x2}" y2="${sh.y2}" stroke="transparent" stroke-width="8"/>`;
    if (sh.t === 'text') return `<rect x="${sh.x - 20 + (sh.tx || 0)}" y="${sh.y - (sh.size || 9) + (sh.ty || 0)}" width="40" height="${(sh.size || 9) + 3}" fill="transparent"/>`;
    return '';
  }
  function outlineFor(sh) {
    const st = 'fill="none" stroke="#2f7dff" stroke-width=".8" stroke-dasharray="2 2" pointer-events="none"';
    if (sh.t === 'line') return `<rect x="${Math.min(sh.x1, sh.x2) - 3}" y="${Math.min(sh.y1, sh.y2) - 3}" width="${Math.abs(sh.x1 - sh.x2) + 6}" height="${Math.abs(sh.y1 - sh.y2) + 6}" ${st}/>`;
    if (sh.t === 'rect') return `<rect x="${sh.x - 3}" y="${sh.y - 3}" width="${sh.width + 6}" height="${sh.h + 6}" ${st}/>`;
    if (sh.t === 'circle') return `<circle cx="${sh.cx}" cy="${sh.cy}" r="${sh.r + 3}" ${st}/>`;
    if (sh.t === 'text') return `<rect x="${sh.x - 22}" y="${sh.y - (sh.size || 9) - 2}" width="44" height="${(sh.size || 9) + 6}" ${st}/>`;
    return `<rect x="${(sh.tx || 0) - 2}" y="${(sh.ty || 0) - 2}" width="6" height="6" fill="#2f7dff" pointer-events="none"/>`;
  }

  const num = (label, key, v, step = 5) => `<label class="fld"><span>${T(label)}</span><input type="number" step="${step}" data-s="${key}" value="${esc(v)}"></label>`;
  function renderSide() {
    const side = $('#b-side');
    const active = document.activeElement && side.contains(document.activeElement) ? document.activeElement.id : null;
    let h = `<div class="fields"><h3>${T('Component')}</h3>
      <label class="fld"><span>${T('Name')}</span><input id="bc-name" data-c="name" value="${esc(comp.name)}"></label>
      <div class="two"><label class="fld"><span>${T('Reference prefix')}</span><input id="bc-prefix" data-c="prefix" value="${esc(comp.prefix || '')}" placeholder="${T('e.g. K, S, U')}"></label><label class="fld"><span>${T('Text under symbol')}</span><input id="bc-sub" data-c="sub" value="${esc(comp.sub || '')}" placeholder="{rating}"></label></div>
      <div class="two"><label class="fld"><span>${T('Width')}</span><input id="bc-w" type="number" min="20" step="20" data-c="w" value="${comp.w}"></label><label class="fld"><span>${T('Height')}</span><input id="bc-h" type="number" min="20" step="20" data-c="h" value="${comp.h}"></label></div>
      <label class="fld"><span>${T('Fields, one per line as')} <code>key = default</code></span><textarea id="bc-props" data-c="props" placeholder="rating = 15A">${esc((comp.props || []).map((p) => `${p.k} = ${p.d == null ? '' : p.d}`).join('\n'))}</textarea></label>
    </div>`;
    if (selected && selected.kind === 'shape' && comp.shapes[selected.i]) {
      const s = comp.shapes[selected.i];
      h += `<div class="fields"><h3>${T('Selected ' + s.t)}</h3>`;
      if (s.t === 'line') h += `<div class="two">${num('x1', 'x1', s.x1)}${num('y1', 'y1', s.y1)}${num('x2', 'x2', s.x2)}${num('y2', 'y2', s.y2)}</div>`;
      if (s.t === 'rect') h += `<div class="two">${num('x', 'x', s.x)}${num('y', 'y', s.y)}${num('Width', 'width', s.width)}${num('Height', 'h', s.h)}${num('Corner radius', 'rx', s.rx || 0, 1)}</div>`;
      if (s.t === 'circle') h += `<div class="two">${num('Centre x', 'cx', s.cx)}${num('Centre y', 'cy', s.cy)}${num('Radius', 'r', s.r, 1)}</div>`;
      if (s.t === 'text') h += `<label class="fld"><span>${T('Text')}</span><input id="bs-text" data-s="text" value="${esc(s.text)}"></label><div class="two">${num('x', 'x', s.x)}${num('y', 'y', s.y)}${num('Size', 'size', s.size || 9, 1)}<label class="fld"><span>${T('Align')}</span><select data-s="anchor">${['start', 'middle', 'end'].map((a) => `<option${(s.anchor || 'middle') === a ? ' selected' : ''} value="${a}">${T(a)}</option>`).join('')}</select></label></div>`;
      if (s.t === 'path') h += `<label class="fld"><span>${T('Path data')}</span><input data-s="d" value="${esc(s.d)}" style="font-family:var(--mono)"></label>`;
      if (s.t !== 'text') {
        const swKey = s.t === 'rect' ? 'sw' : 'w';
        const swVal = s[swKey] != null ? s[swKey] : 2;
        h += `<div class="two">${num('Line width', swKey, swVal, 0.5)}`;
        if (s.t !== 'line') h += `<label class="fld"><span>${T('Fill')}</span><select data-s="fill">${[['paper', 'White'], ['none', 'None'], ['ink', 'Black']].map(([v, n]) => `<option value="${v}"${(s.fill || (s.t === 'path' ? 'none' : 'paper')) === v ? ' selected' : ''}>${T(n)}</option>`).join('')}</select></label>`;
        h += `</div><label class="fld check"><input type="checkbox" data-s="dash"${s.dash ? ' checked' : ''}><span>${T('Dashed')}</span></label>`;
        if (s.t === 'line' || s.t === 'path') {
          const cur = s.wire ? (L.COLOURS.find((c) => c.hex === s.stroke) || {}).id || '' : '';
          h += `<label class="fld"><span>${T('Draw as a wire, in colour')}</span><select data-s="wirecol"><option value="">${T('No (plain line)')}</option>${L.COLOURS.map((c) => `<option value="${c.id}"${cur === c.id ? ' selected' : ''}>${T(c.name)}</option>`).join('')}</select></label>`;
        }
      }
      h += `<div class="row-btns"><button class="btn danger" data-b="del">${T('Delete shape')}</button><button class="btn" data-b="dup">${T('Duplicate')}</button></div></div>`;
    }
    if (selected && selected.kind === 'pin' && comp.pins[selected.i]) {
      const pn = comp.pins[selected.i];
      h += `<div class="fields"><h3>${T('Selected pin')}</h3><div class="two"><label class="fld"><span>${T('Pin number / id')}</span><input id="bp-id" data-p="id" value="${esc(pn.id)}"></label><label class="fld"><span>${T('Description')}</span><input id="bp-n" data-p="n" value="${esc(pn.n || '')}" placeholder="${T('e.g. Ignition +')}"></label></div>
      <label class="fld"><span>${T('Lead colour (wires drawn from this pin take it)')}</span><select data-p="c"><option value="">${T('None')}</option>${L.COLOURS.map((c) => `<option value="${c.id}"${pn.c === c.id ? ' selected' : ''}>${T(c.name)}</option>`).join('')}</select></label>
        <div class="two"><label class="fld"><span>x</span><input type="number" step="10" data-p="x" value="${pn.x}"></label><label class="fld"><span>y</span><input type="number" step="10" data-p="y" value="${pn.y}"></label></div>
        <div class="row-btns"><button class="btn danger" data-b="del">${T('Delete pin')}</button></div></div>`;
    }
    if (comp.inside && (comp.inside.parts || []).length) {
      const count = {}; comp.inside.parts.forEach((x) => { const nm = T((L.LIBRARY[x.type] || {}).name || x.type); count[nm] = (count[nm] || 0) + 1; });
      h += `<div class="fields"><h3>${T('Inside this component')}</h3><p class="muted" style="margin:0;font-size:12px">${esc(Object.entries(count).map(([k, v]) => `${v} × ${k}`).join(', '))}. ${T('Trace, live test and fuse loads go through them. They stay linked to their pins when you rename a pin.')}</p></div>`;
    }
    // switch positions: a key switch or multi-position switch made here works in trace and live test
    {
      const pins = new Set(comp.pins.map((p) => String(p.id)));
      const bad = [...new Set((comp.positions || []).flatMap((x) => x.joins.flat()).filter((id) => !pins.has(String(id))))];
      const text = comp._posText != null ? comp._posText : positionsText(comp.positions);
      h += `<div class="fields"><h3>${T('Switch positions')}</h3>
        <label class="fld"><span>${T('One position per line as')} <code>${T('name')}: 1-2, 1-3</code>. ${T('The first line is where it rests. Leave empty if it is not a switch.')}</span><textarea id="bc-pos" data-c="positions" rows="4" placeholder="${T('Off:')}&#10;${T('Ignition')}: 5-1&#10;${T('Start')}: 5-1, 5-4">${esc(text)}</textarea></label>
        ${bad.length ? `<div class="callout warn">${T('No pin with this id:')} ${esc(bad.join(', '))}</div>` : (comp.positions || []).length === 1 ? `<div class="callout warn">${T('A switch needs at least two positions.')}</div>` : ''}</div>`;
    }
    const dupIds = comp.pins.map((p) => p.id).filter((id, i, a) => a.indexOf(id) !== i);
    h += `<div class="fields"><h3>${T('Pins')} (${comp.pins.length})</h3>${dupIds.length ? `<div class="callout warn">${T('Pin ids must be unique:')} ${esc(dupIds.join(', '))}</div>` : ''}${comp.pins.length ? `<div class="b-list">${comp.pins.map((p, i) => `<button data-pick="pin:${i}" class="${selected && selected.kind === 'pin' && selected.i === i ? 'on' : ''}">${esc(p.id)} · ${esc(p.n || '')} (${p.x}, ${p.y})</button>`).join('')}</div>` : `<p class="muted" style="margin:0;font-size:12px">${T('Use the Pin tool and click on the edge of the symbol where wires should attach.')}</p>`}</div>`;
    h += `<div class="fields"><h3>${T('Shapes')} (${comp.shapes.length})</h3><div class="b-list">${comp.shapes.map((s, i) => `<button data-pick="shape:${i}" class="${selected && selected.kind === 'shape' && selected.i === i ? 'on' : ''}">${T(s.t)}${s.t === 'text' ? ' “' + esc(s.text) + '”' : ''}</button>`).join('')}</div></div>`;
    h += `<div class="fields"><h3>${T('Preview')}</h3><div style="background:#fff;border:1px solid var(--line);border-radius:4px;padding:8px">${previewSVG()}</div></div>`;
    side.innerHTML = h;
    if (active && document.getElementById(active)) { const el = document.getElementById(active); el.focus(); if (el.setSelectionRange && el.type === 'text') { const n = el.value.length; el.setSelectionRange(n, n); } }
  }
  function previewSVG() {
    const tmp = toDef();
    const doc = { customParts: [tmp], parts: [], wires: [] };
    const p = { id: 'x', type: tmp.id, x: 0, y: 0, rot: 0, label: (tmp.prefix || '') + '1', props: {} };
    doc.parts.push(p);
    const b = L.bounds(doc);
    return `<svg viewBox="${b.x - 10} ${b.y - 10} ${b.w + 20} ${b.h + 20}" style="width:100%;max-height:160px">${L.renderDiagram(doc)}</svg>`;
  }

  function sideInput(e) {
    const t = e.target;
    if (t.dataset.c) {
      const k = t.dataset.c;
      if (k === 'w' || k === 'h') { const v = Math.max(20, Math.round((parseInt(t.value, 10) || 20) / 20) * 20); if (t.value !== '' && e.type === 'input') comp[k] = v; }
      else if (k === 'positions') { comp._posText = t.value; comp.positions = parsePositions(t.value, comp.pins.map((p) => String(p.id))); }
      else if (k === 'props') { const had = new Map((comp.props || []).map((x) => [x.k, x])); comp.props = t.value.split('\n').map((line) => { const i = line.indexOf('='); const key = (i < 0 ? line : line.slice(0, i)).trim().replace(/[^A-Za-z0-9_]/g, '_'); return key ? { ...(had.get(key) || {}), k: key, l: (had.get(key) || {}).l || key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '), d: i < 0 ? '' : line.slice(i + 1).trim() } : null; }).filter(Boolean); }
      else comp[k] = t.value;
      renderCanvas(); return;
    }
    if (t.dataset.s && selected && selected.kind === 'shape') {
      const s = comp.shapes[selected.i], k = t.dataset.s;
      if (k === 'wirecol') { const c = L.COLOURS.find((x) => x.id === t.value); if (c) { s.wire = true; s.stroke = c.hex; if (s.w == null || s.w === 2) s.w = 2.2; } else { delete s.wire; delete s.stroke; } renderCanvas(); return; }
      if (t.type === 'checkbox') { if (t.checked) s.dash = '4 3'; else delete s.dash; }
      else if (t.type === 'number') { const v = parseFloat(t.value); if (!isNaN(v)) s[k] = v; }
      else s[k] = t.value;
      renderCanvas(); return;
    }
    if (t.dataset.p && selected && selected.kind === 'pin') {
      const pn = comp.pins[selected.i], k = t.dataset.p;
      if (k === 'x' || k === 'y') { const v = parseFloat(t.value); if (!isNaN(v)) pn[k] = Math.max(0, Math.min(k === 'x' ? comp.w : comp.h, S10(v))); }
      else if (k === 'c') { if (t.value) pn.c = t.value; else delete pn.c; }
      else pn[k] = t.value.trim();
      renderCanvas();
    }
  }
  function sideClick(e) {
    const pick = e.target.closest('[data-pick]');
    if (pick) { const [kind, i] = pick.dataset.pick.split(':'); selected = { kind, i: +i }; tool = 'select'; renderAll(); return; }
    const b = e.target.closest('[data-b]');
    if (!b) return;
    if (b.dataset.b === 'del') removeSelected();
    if (b.dataset.b === 'dup' && selected.kind === 'shape') { remember(); const s = JSON.parse(JSON.stringify(comp.shapes[selected.i])); moveShape(s, 5, 5); comp.shapes.push(s); selected = { kind: 'shape', i: comp.shapes.length - 1 }; renderAll(); }
  }
  function removeSelected() {
    if (!selected) return;
    remember();
    if (selected.kind === 'shape') comp.shapes.splice(selected.i, 1); else comp.pins.splice(selected.i, 1);
    selected = null; renderAll();
  }

  /* Switch positions as text, one per line: "Name: 1-2, 1-3". A pin id may itself hold a dash;
     each pair is split where both halves are pins of the component. */
  function positionsText(list) {
    return (list || []).map((x) => `${x.name}:${x.joins.length ? ' ' + x.joins.map((j) => j.join('-')).join(', ') : ''}`).join('\n');
  }
  function parsePositions(text, pinIds) {
    const pins = new Set(pinIds);
    const pair = (s) => {
      s = s.trim().replace(/\s+to\s+|\s*[–—]\s*/gi, '-');
      if (!s) return null;
      const cuts = [];
      for (let i = s.indexOf('-'); i > 0; i = s.indexOf('-', i + 1)) cuts.push([s.slice(0, i).trim(), s.slice(i + 1).trim()]);
      return cuts.find(([a, b]) => pins.has(a) && pins.has(b)) || cuts[0] || null;
    };
    return String(text || '').split('\n').map((line) => {
      const i = line.indexOf(':');
      const name = (i < 0 ? line : line.slice(0, i)).trim();
      if (!name) return null;
      return { name, joins: i < 0 ? [] : line.slice(i + 1).split(',').map(pair).filter((j) => j && j[0] && j[1]) };
    }).filter(Boolean);
  }

  /* Pins renamed and pins taken away since the component was last saved. */
  function pinChanges() {
    const map = {}, kept = new Set();
    comp.pins.forEach((p) => { if (p._was == null) return; kept.add(p._was); if (String(p.id) !== p._was) map[p._was] = String(p.id); });
    return { map, removed: savedPins.filter((id) => !kept.has(id)) };
  }
  function toDef() {
    const d = { id: comp.id, custom: true, cat: 'My components', name: comp.name || 'Custom component', prefix: (comp.prefix || '').trim(), sub: comp.sub || '', props: comp.props || [], w: comp.w, h: comp.h, pins: comp.pins.map((p) => ({ id: String(p.id), x: p.x, y: p.y, n: p.n || String(p.id), ...(p.c ? { c: p.c } : {}), ...(p.tr ? { tr: p.tr } : {}) })), shapes: comp.shapes };
    const { map, removed } = pinChanges(), rev = (comp.rev || 0) + 1;
    d.rev = rev;
    d.renames = (comp.renames || []).slice(-49);
    if (Object.keys(map).length) d.renames.push({ rev, map });
    if (!d.renames.length) delete d.renames;
    // the parts inside a component (fuses, relays) follow its pins: renamed pins keep their links
    if (comp.inside) {
      const ins = JSON.parse(JSON.stringify(comp.inside)), gone = new Set(removed);
      ins.links = (ins.links || []).map((l) => l.map((e) => (map[e] != null ? map[e] : e))).filter((l) => !l.some((e) => gone.has(e)));
      d.inside = ins;
    }
    if ((comp.positions || []).length >= 2) {
      const gone = new Set(removed);
      d.positions = comp.positions.map((x) => ({ name: x.name, joins: x.joins.map((j) => j.map((e) => (map[e] != null ? map[e] : e))).filter((j) => !j.some((e) => gone.has(e))) }));
    }
    if (comp.tags) d.tags = comp.tags;
    if (comp.partial) d.partial = comp.partial;
    return d;
  }
  async function save(place) {
    const d = toDef();
    const ids = d.pins.map((p) => p.id);
    if (new Set(ids).size !== ids.length) { window.LoomEditor.toast(t('Give every pin a different id before saving.')); return; }
    if (!d.shapes.length) { window.LoomEditor.toast(t('Draw at least one shape first.')); return; }
    // warn before taking away pins that have wires on them in the open project
    const use = editingId && window.LoomEditor.pinUse ? window.LoomEditor.pinUse(d.id) : {};
    const hit = pinChanges().removed.filter((id) => use[id]);
    const key = hit.join('|');
    if (hit.length && armedSave !== key) {
      armedSave = key;
      const n = hit.reduce((a, id) => a + use[id], 0);
      const box = $('#b-side'), note = document.createElement('div');
      note.className = 'callout warn'; note.id = 'b-pinwarn';
      note.textContent = `${t('Pins removed that have wires on them in this project:')} ${hit.join(', ')} (${n} ${n === 1 ? t('wire') : t('wires')}). ${t('Saving takes those wires off. Put the pin back, or click Save again to go ahead. Ctrl+Z on the drawing undoes it.')}`;
      const old = $('#b-pinwarn'); if (old) old.remove();
      box.prepend(note); box.scrollTop = 0;
      return;
    }
    armedSave = '';
    d.pins.forEach((p) => { p.x = Math.max(0, Math.min(d.w, S10(p.x))); p.y = Math.max(0, Math.min(d.h, S10(p.y))); });
    await window.LoomEditor.saveComponent(d);
    close();
    if (place) window.LoomEditor.place(d.id);
    window.LoomEditor.toast(t('Saved to My components:') + ' ' + d.name);
  }

  root.tabIndex = -1;
  window.LoomBuilder = { open };
})();
