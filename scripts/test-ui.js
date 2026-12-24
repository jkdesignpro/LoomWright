// Click-through test of the editor in a real browser (Chromium through Playwright):
// every menu command on the example and on each starter circuit, then a scripted session of
// placing parts, wiring pin to pin, undo, paste, the live test with current flow and paths,
// and reopening from the autosave. Fails on any page error.
//   npm run test:ui      (needs: npx playwright install chromium)
// Copyright (C) 2026 LoomWright contributors. SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..', 'app');
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(APP, u === '/' ? 'index.html' : u);
  if (!f.startsWith(APP)) { r.writeHead(403); r.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const errors = []; let step = 'start';
  page.on('pageerror', (e) => errors.push(`[${step}] ${e.message}\n${(e.stack || '').split('\n').slice(1, 3).join('\n')}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${step}] console: ${m.text()}`); });
  page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(url);
  await page.waitForFunction(() => window.LoomEditor && window.LoomEditor.project);
  const E = (f, a) => page.evaluate(f, a);
  const counts = () => E(() => { const p = window.LoomEditor.project; return { parts: p.sheets[0].parts.length, wires: p.sheets[0].wires.length }; });

  // 1. every command, on the example and each starter circuit
  const src = fs.readFileSync(path.join(APP, 'editor.js'), 'utf8');
  const block = src.slice(src.indexOf('const COMMANDS = {'), src.indexOf('const MENUS = ['));
  const cmds = [...block.matchAll(/^\s{4}'?([a-z0-9-]+)'?: \{ label:/gm)].map((m) => m[1]).filter((c) => c !== 'close-tab');
  assert.ok(cmds.length > 80, `found ${cmds.length} commands`);
  const projects = await E(() => {
    const L = window.Loom, out = [['example', window.LoomSample()]];
    L.templateList().forEach((tp) => { const p = L.newDoc(tp.name); L.applyProjectType(p, tp.type || (/cu-|dol-/.test(tp.id) ? (tp.id.startsWith('cu') ? 'household' : 'factory') : 'vehicle')); const b = L.templateBlock(tp.id, p); p.sheets[0].parts = b.parts; p.sheets[0].wires = b.wires; out.push([tp.id, p]); });
    return out;
  });
  for (const [name, doc] of projects) {
    step = name + ': open';
    await E(([d, n]) => window.LoomEditor.loadProject(d, n), [doc, name]);
    for (const c of cmds) {
      step = `${name}: ${c}`;
      await E((c) => window.LoomEditor.runCommand(c), c);
      await page.waitForTimeout(30);
      const main = page.locator('#modal:not([hidden]) .btn.primary').first();
      if (name === 'example' && await main.count() && await main.isVisible() && await main.isEnabled()) { await main.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(150); }
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      await E(() => { const x = window.LoomEditor; try { x.closeModal(); } catch (e) { /* none open */ } if (window.LoomViews) window.LoomViews.close(); if (window.LoomAirView && window.LoomAirView.isOpen()) window.LoomAirView.close(); if (!document.querySelector('#builder').hidden) document.querySelector('#b-cancel').click(); });
      if (await E(() => document.body.classList.contains('testing'))) await E(() => window.LoomEditor.runCommand('test'));
    }
  }
  console.log(`ok: ${cmds.length} commands on ${projects.length} projects`);

  // 2. a scripted session
  step = 'new project';
  await E(() => window.LoomEditor.loadProject({ format: 'loomwright', version: 3, title: 'UI test', sheets: [{ id: 's1', name: 'Sheet 1', parts: [], wires: [] }] }, 'ui'));
  for (const t of ['battery', 'fuse', 'switch_spst', 'lamp', 'ground_chassis']) await E((t) => window.LoomEditor.place(t), t);
  assert.deepStrictEqual(await counts(), { parts: 5, wires: 0 }, 'five parts placed');
  step = 'drag parts apart';
  const ids = await E(() => window.LoomEditor.project.sheets[0].parts.map((p) => p.id));
  for (let i = 0; i < ids.length; i++) {
    const bb = await page.locator(`#canvas [data-part="${ids[i]}"]`).first().boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 + 10, bb.y + bb.height / 2 + 5, { steps: 3 });
    await page.mouse.move(480 + i * 170, 300 + (i % 2) * 120, { steps: 8 }); await page.mouse.up();
  }
  await page.keyboard.press('Escape');
  step = 'wire pin to pin';
  const pin = async (i, id) => { const bb = await page.locator(`#canvas [data-pin="${ids[i]}|${id}"]`).boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
  for (const [a, ap, b, bp] of [[0, '+', 1, '1'], [1, '2', 2, '1'], [2, '2', 3, '1'], [3, '2', 4, 'G'], [0, '-', 4, 'G']]) {
    const A = await pin(a, ap), B = await pin(b, bp);
    await page.mouse.click(A.x, A.y); await page.mouse.click(B.x, B.y);
  }
  assert.deepStrictEqual(await counts(), { parts: 5, wires: 5 }, 'five wires drawn');
  const colours = await E(() => window.LoomEditor.project.sheets[0].wires.map((w) => w.colour));
  assert.deepStrictEqual(colours.slice(3), ['black', 'black'], 'earth wires start black');
  assert.deepStrictEqual(await E(() => window.Loom.validate(window.LoomEditor.project).filter((c) => c.level !== 'info').map((c) => c.text)), [], 'the circuit checks clean');
  step = 'undo and redo';
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.locator('#canvas').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press(`${mod}+z`);
  assert.strictEqual((await counts()).wires, 2, 'three undos take three wires off');
  for (let i = 0; i < 3; i++) await page.keyboard.press(`${mod}+y`);
  assert.strictEqual((await counts()).wires, 5, 'redo puts them back');
  step = 'copy, paste, delete';
  await page.keyboard.press(`${mod}+a`); await page.keyboard.press(`${mod}+c`); await page.keyboard.press(`${mod}+v`);
  assert.deepStrictEqual(await counts(), { parts: 10, wires: 10 }, 'paste copies parts and wires');
  await page.keyboard.press('Delete');
  assert.deepStrictEqual(await counts(), { parts: 5, wires: 5 }, 'delete removes the pasted copy');
  step = 'live test';
  await E(() => { window.__ui = JSON.parse(JSON.stringify(window.LoomEditor.project)); window.LoomEditor.runCommand('test'); });
  const lamp = await page.locator(`#canvas [data-part="${ids[3]}"]`).first().boundingBox();
  const clickLamp = () => page.mouse.click(lamp.x + lamp.width / 2, lamp.y + lamp.height / 2);
  await clickLamp();
  assert.ok((await page.locator('#inspector').innerText()).includes('It would run with'), 'clicking a lamp that is off says what would run it');
  await page.locator('#inspector [data-act="test-why-apply"]').click();
  assert.ok(await E((id) => window.LoomEditor.liveTest.sim.loads.has(id), ids[3]), 'and the button makes the change: the lamp is on');
  assert.strictEqual(await page.locator('#inspector [data-act="test-unfocus"]').count(), 1, 'with its current path shown');
  await page.locator('#inspector [data-act="test-unfocus"]').click();
  await page.locator('#inspector input[data-testflow]').check();
  assert.ok(await page.locator('#canvas .lw-flow').count() >= 4, 'current flow shown on the live wires');
  await clickLamp();
  assert.strictEqual(await page.locator('#inspector [data-act="test-unfocus"]').count(), 1, 'clicking the running lamp shows its current path');
  await E(() => window.LoomEditor.runCommand('test'));

  step = 'flasher and timer';
  await E(() => {
    const L = window.Loom, q = L.newDoc('Time'), v = L.view(q, 0);
    const bat = L.addPart(v, 'battery', { x: 400, y: 200 }), fl = L.addPart(v, 'flasher', { x: 560, y: 200 }), la = L.addPart(v, 'lamp', { x: 720, y: 200, props: { watts: '5W' } }), k = L.addPart(v, 'timer_relay', { x: 560, y: 360, props: { delay: '1s' } }), lb = L.addPart(v, 'lamp', { x: 720, y: 360, props: { watts: '5W' } }), g = L.addPart(v, 'ground_chassis', { x: 880, y: 300 });
    [[bat, '+', fl, 'B'], [fl, 'L', la, '1'], [la, '2', g, 'G'], [bat, '+', k, '86'], [k, '85', g, 'G'], [bat, '+', k, '30'], [k, '87', lb, '1'], [lb, '2', g, 'G'], [bat, '-', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
    window.__ids = { la: la.id, lb: lb.id, k: k.id };
    window.LoomEditor.loadProject(q, 'time');
    window.LoomEditor.runCommand('test');
  });
  assert.ok(await E(() => { const x = window.LoomEditor.liveTest; return !!x.blink && x.sim.loads.has(window.__ids.la) && !x.blink.loads.has(window.__ids.la) && x.sim.loads.has(window.__ids.lb); }), 'the flasher lamp has an off beat; the timer lamp starts on');
  const kb = await page.locator(`#canvas [data-part="${await E(() => window.__ids.k)}"]`).first().boundingBox();
  await page.mouse.click(kb.x + kb.width / 2, kb.y + kb.height / 2);
  assert.strictEqual(await page.locator('#inspector [data-act="test-unfocus"]').count(), 1, 'clicking a pulled-in relay shows its coil path');
  const phases = new Set();
  for (let i = 0; i < 8; i++) { phases.add(await E(() => window.LoomEditor.liveTest.phase)); await page.waitForTimeout(210); }
  assert.strictEqual(phases.size, 2, 'the flasher flashes');
  assert.ok(await E(() => { const x = window.LoomEditor.liveTest; return !x.sim.loads.has(window.__ids.lb) && x.sim.loads.has(window.__ids.la); }), 'after a second the timer relay has dropped out; the flasher circuit carries on');
  await E(() => window.LoomEditor.runCommand('test'));

  step = 'push button and fuse box';
  await E(() => {
    const L = window.Loom, q = L.newDoc('Press'), v = L.view(q, 0);
    const bat = L.addPart(v, 'battery', { x: 400, y: 200 }), fb = L.addPart(v, 'fuse_box', { x: 540, y: 180, props: { ways: 2, ratings: '10A,10A' } }), pb = L.addPart(v, 'switch_push_no', { x: 720, y: 200 }), la = L.addPart(v, 'lamp', { x: 860, y: 190, props: { watts: '5W' } }), lb = L.addPart(v, 'lamp', { x: 860, y: 300, props: { watts: '5W' } }), g = L.addPart(v, 'ground_chassis', { x: 1000, y: 380 });
    [[bat, '+', fb, 'IN'], [fb, '1', pb, '1'], [pb, '2', la, '1'], [la, '2', g, 'G'], [fb, '2', lb, '1'], [lb, '2', g, 'G'], [bat, '-', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
    window.__ids = { la: la.id, lb: lb.id, pb: pb.id, fb: fb.id };
    window.LoomEditor.loadProject(q, 'press');
    window.LoomEditor.runCommand('test');
  });
  const on = (k) => E((k) => window.LoomEditor.liveTest.sim.loads.has(window.__ids[k]), k);
  assert.deepStrictEqual([await on('la'), await on('lb')], [false, true], 'the lamp behind the push button is off, the other on');
  const pbb = await page.locator(`#canvas [data-part="${await E(() => window.__ids.pb)}"]`).first().boundingBox();
  await page.mouse.move(pbb.x + pbb.width / 2, pbb.y + pbb.height / 2); await page.mouse.down();
  assert.ok(await on('la'), 'holding the push button in lights its lamp');
  await page.mouse.up(); await page.waitForTimeout(700);
  assert.ok(!(await on('la')), 'and it springs back when let go');
  const way2 = await page.locator(`#canvas [data-pin="${await E(() => window.__ids.fb)}|2"]`).boundingBox();
  await page.mouse.click(way2.x + way2.width / 2 - 18, way2.y + way2.height / 2);
  assert.ok(!(await on('lb')), 'clicking a fuse in the fuse box blows that fuse');
  await page.mouse.click(way2.x + way2.width / 2 - 18, way2.y + way2.height / 2);
  assert.ok(await on('lb'), 'and clicking it again mends it');
  await E(() => window.LoomEditor.runCommand('test'));

  step = 'mains motor in the live test';
  await E(() => {
    const L = window.Loom, tp = L.templateList().find((x) => x.id === 'dol-starter'), q = L.newDoc('Starter');
    L.applyProjectType(q, 'factory');
    const bl = L.templateBlock(tp.id, q); q.sheets[0].parts = bl.parts; q.sheets[0].wires = bl.wires;
    const id = (type) => q.sheets[0].parts.find((p) => p.type === type).id;
    window.__ids = { m: id('motor3'), stop: id('pb_stop') };
    window.LoomEditor.loadProject(q, 'starter');
  });
  // a mains project shows the disclaimer a moment after it opens, the first time
  await page.waitForTimeout(450);
  const understood = page.locator('#modal:not([hidden]) .btn.primary').first();
  if (await understood.count()) await understood.click();
  await E(() => { window.LoomEditor.runCommand('test'); window.LoomEditor.runCommand('fit'); });
  const centre = async (k) => { const bb = await page.locator(`#canvas [data-part="${await E((k) => window.__ids[k], k)}"]`).first().boundingBox(); return [bb.x + bb.width / 2, bb.y + bb.height / 2]; };
  await page.mouse.click(...await centre('m'));
  assert.ok(/springs back/.test(await page.locator('#inspector .callout.note').innerText()), 'a stopped motor is told it needs the start button, which springs back');
  assert.ok(await E(() => { const a = document.querySelector('#test-answer'), c = document.querySelector('#inspector [data-test]'); return !!a && !!c && !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'the answer comes before the list of controls');
  await page.locator('#inspector [data-act="test-why-apply"]').click();
  assert.ok(await on('m'), 'making that change starts the motor');
  assert.ok(await E(() => { const x = window.LoomEditor.liveTest; return !!x.focus && Object.values(x.state).includes(1); }), 'with the start button in and the motor\'s supply path shown');
  assert.ok(await E(() => { const x = window.LoomEditor.liveTest, path = window.Loom.currentPath(x.flowSol, x.focus.sheetId, x.focus.partId); return !!path && path.wires.size >= 9; }), 'the path runs back through all three phases');
  await page.waitForTimeout(1800);
  assert.ok(await E(() => !Object.values(window.LoomEditor.liveTest.state).includes(1)) && await on('m'), 'the button springs back and the contactor holds the motor in');
  await page.mouse.click(...await centre('stop')); await page.waitForTimeout(700);
  assert.ok(!(await on('m')), 'the stop button drops it out');
  await E(() => window.LoomEditor.runCommand('test'));
  await E(() => { const L = window.Loom, q = L.newDoc('Bare'), v = L.view(q, 0); L.addPart(v, 'lamp', { x: 400, y: 200 }); window.LoomEditor.loadProject(q, 'bare'); window.LoomEditor.runCommand('test'); });
  assert.ok(/no supply/.test(await page.locator('#inspector').innerText()), 'a project with no supply says so in the live test');
  await E(() => window.LoomEditor.runCommand('test'));

  step = 'component builder keys';
  await E(() => window.LoomEditor.runCommand('builder'));
  const bs = await page.locator('#b-svg').boundingBox();
  await page.keyboard.press('b');
  await page.mouse.move(bs.x + bs.width / 2 - 30, bs.y + bs.height / 2 - 20); await page.mouse.down();
  await page.mouse.move(bs.x + bs.width / 2 + 30, bs.y + bs.height / 2 + 20, { steps: 4 }); await page.mouse.up();
  await page.locator('#builder').focus();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  assert.ok(await E(() => !document.querySelector('#builder').hidden), 'Esc does not throw away a changed component');
  await page.locator('#b-cancel').click();
  await E(() => window.LoomEditor.runCommand('builder'));
  await page.keyboard.press('Escape');
  assert.ok(await E(() => document.querySelector('#builder').hidden), 'Esc closes an untouched builder');
  await E(() => window.LoomEditor.loadProject(window.__ui, 'ui'));
  step = 'reopen from autosave';
  await page.waitForTimeout(300);
  await page.reload(); await page.waitForFunction(() => window.LoomEditor && window.LoomEditor.project);
  assert.strictEqual(await E(() => window.LoomEditor.project.title), 'UI test', 'the open project comes back after a reload');
  assert.deepStrictEqual(await counts(), { parts: 5, wires: 5 }, 'with its parts and wires');
  console.log('ok: editing session');

  await browser.close(); server.close();
  assert.deepStrictEqual(errors, [], 'page errors:\n' + errors.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
