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
  await E(() => window.LoomEditor.runCommand('test'));
  await E((id) => { const k = window.Loom.partKey(window.LoomEditor.project.sheets[0].parts.find((p) => p.id === id)); const s = document.querySelector(`#inspector select[data-test="${k}"]`); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); }, ids[2]);
  await page.locator('#inspector input[data-testflow]').check();
  assert.ok(await page.locator('#canvas .lw-flow').count() >= 4, 'current flow shown on the live wires');
  const lamp = await page.locator(`#canvas [data-part="${ids[3]}"]`).first().boundingBox();
  await page.mouse.click(lamp.x + lamp.width / 2, lamp.y + lamp.height / 2);
  assert.strictEqual(await page.locator('#inspector [data-act="test-unfocus"]').count(), 1, 'clicking the lamp shows its current path');
  await E(() => window.LoomEditor.runCommand('test'));
  step = 'reopen from autosave';
  await page.waitForTimeout(300);
  await page.reload(); await page.waitForFunction(() => window.LoomEditor && window.LoomEditor.project);
  assert.strictEqual(await E(() => window.LoomEditor.project.title), 'UI test', 'the open project comes back after a reload');
  assert.deepStrictEqual(await counts(), { parts: 5, wires: 5 }, 'with its parts and wires');
  console.log('ok: editing session');

  await browser.close(); server.close();
  assert.deepStrictEqual(errors, [], 'page errors:\n' + errors.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
