// Core library checks: every symbol sits on the grid, projects with sheets work,
// and the example project is valid.
// Copyright (C) 2026 LoomWright contributors. SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const assert = require('assert');
const L = require('../app/core/loom.js');
const sample = require('../app/sample.js');

// every library symbol
const project = L.newDoc('test');
const d = L.view(project, 0);
let n = 0;
for (const type of Object.keys(L.LIBRARY)) {
  const p = L.addPart(d, type);
  const r = L.resolved(d, p);
  assert.ok(r.w % 20 === 0 && r.h % 20 === 0, `${type}: size ${r.w}x${r.h} must be multiples of 20 so rotation keeps pins on the grid`);
  r.pins.forEach((pn) => assert.ok(pn.x % 10 === 0 && pn.y % 10 === 0, `${type}: pin ${pn.id} off grid`));
  const ids = r.pins.map((x) => x.id);
  assert.strictEqual(new Set(ids).size, ids.length, `${type}: duplicate pin ids`);
  assert.ok(L.symbolSVG(r).length > 0, `${type}: empty symbol`);
  n++;
}

// the example project
const s = sample();
assert.strictEqual(s.sheets.length, 3, 'example has three sheets');
const vs = L.views(s);
vs.forEach((v) => assert.ok(v.wires.every((w) => L.wirePoints(v, w)), `sheet ${v.sheetNo}: every wire resolves`));
assert.deepStrictEqual(L.validate(s).filter((c) => c.level === 'error'), [], 'example has no errors');
vs.forEach((v) => assert.ok(L.exportSVG(v).includes(`${v.sheetNo} of 3`), 'title block shows the sheet number'));
const names = L.wireList(s).map((r) => r.name);
assert.strictEqual(new Set(names).size, names.length, 'wire numbers are unique across sheets');
const nr = L.colourUsage(s).find((e) => e.code === 'NR');
assert.ok(nr && nr.uses.length >= 2 && new Set(nr.uses.map((u) => u.harness)).size >= 2, 'brown/red is reused in more than one harness');

// file round trip, and version 1 files open as one sheet
const round = L.normalise(JSON.parse(JSON.stringify(s)));
assert.strictEqual(L.wireList(round).length, L.wireList(s).length, 'round trip keeps wires');
const v1 = L.normalise({ format: L.FORMAT, version: 1, title: 'Old', parts: s.sheets[0].parts, wires: s.sheets[0].wires });
assert.strictEqual(v1.sheets.length, 1, 'v1 file becomes one sheet');
assert.strictEqual(v1.sheets[0].wires.length, s.sheets[0].wires.length, 'v1 wires kept');

// sheet lookup
assert.strictEqual(L.view(s, 1).sheet, s.sheets[1], 'numeric index is 0-based');
assert.strictEqual(L.view(s, '2').sheet, s.sheets[1], 'string number is 1-based');
assert.strictEqual(L.view(s, s.sheets[1].name).sheet, s.sheets[1], 'lookup by name');

// voltage drop checks follow the system voltage
{
  const t = L.newDoc('drop'); const v = L.view(t, 0);
  L.addPart(v, 'battery', { label: 'B1' }); L.addPart(v, 'lamp', { label: 'H1' });
  L.addWire(v, 'B1:+', 'H1:1', { colour: 'red', gauge: '1.0', length: 6, current: 5 });
  const warns = () => L.validate(t).filter((c) => /voltage drop/.test(c.text)).length;
  assert.strictEqual(warns(), 1, '1.0mm² at 5A over 6m is over 3% of 12V');
  t.settings.volts = '24';
  assert.strictEqual(warns(), 0, 'the same wire is under 3% of 24V');
}

// colour codes
assert.strictEqual(L.wireCode({ settings: { standard: 'lr' } }, { colour: 'brown', tracer: 'red' }), 'NR');
assert.strictEqual(L.wireCode({ settings: { standard: 'din' } }, { colour: 'brown', tracer: 'red' }), 'BN/RD');
assert.strictEqual(L.wireCode({ settings: { standard: 'sae' } }, { colour: 'brown', tracer: 'red' }), 'BRN/RED');
// revision history: issue, change, compare, clouds, restore
{
  const p = sample();
  p.revisions = []; p.meta.revision = 'A';
  const a = L.issueRevision(p, { description: 'First issue', by: 'test', date: '2026-01-01' });
  assert.strictEqual(a.rev, 'A', 'first issue keeps the current letter');
  const sheet = p.sheets[0], v = L.view(p, sheet);
  const w = sheet.wires[0], oldColour = w.colour;
  w.colour = oldColour === 'green' ? 'blue' : 'green';
  const added = L.addPart(v, 'lamp', { label: 'H99' });
  const d = L.compareRevisions(p, 'A', 'current');
  const lines = L.describeDiff(d);
  assert.ok(lines.some((x) => x.includes('added H99')), 'compare lists the new part');
  assert.ok(lines.some((x) => x.includes(`wire ${w.name}`) && x.includes('colour')), 'compare lists the colour change');
  const c = L.cloudsFor(p, 'A', sheet.id);
  assert.ok(c.parts.has(added.id) && c.wires.has(w.id), 'revision clouds mark what changed');
  assert.strictEqual(c.rev, 'B', 'clouds are tagged with the next letter');
  const plain = L.exportSVG(L.view(p, sheet));
  p.settings.clouds = 'A';
  const clouded = L.exportSVG(L.view(p, sheet));
  assert.ok(clouded.length > plain.length && clouded.includes('#c0392b'), 'clouds drawn on the sheet');
  const b = L.issueRevision(p, { description: 'Added work lamp' });
  assert.strictEqual(b.rev, 'B', 'next issue moves the letter on');
  assert.strictEqual(L.nextRevision('Z'), 'AA'); assert.strictEqual(L.nextRevision('P3'), 'P4');
  L.restoreRevision(p, 'A');
  assert.strictEqual(p.sheets[0].wires[0].colour, oldColour, 'restore puts the colour back');
  assert.ok(!p.sheets[0].parts.some((x) => x.label === 'H99'), 'restore removes the new part');
  assert.strictEqual(p.revisions.length, 2, 'restore keeps the revision list');
  const rt = L.normalise(JSON.parse(JSON.stringify(p)));
  assert.strictEqual(rt.revisions.length, 2, 'revisions are saved in the file');
}

// nets, trace and the live test
{
  const p = sample();
  const nets = L.nets(p);
  const earth = nets.find((x) => x.earth);
  assert.ok(earth && earth.name === 'EARTH' && earth.wires.length > 5, 'earth net found across sheets');
  const w = p.sheets[1].wires[0];
  const net = L.netOf(p, p.sheets[1].id, w.from);
  assert.ok(net && net.wires.some((x) => x.wire.id === w.id), 'a wire belongs to its net');
  const off = L.simulate(p, {});
  const keys = [];
  p.sheets.forEach((sh) => sh.parts.forEach((x) => { const st = L.partStates(L.view(p, sh), x); if (st && x.type !== 'fuse_maxi') keys.push(st); }));
  const on = {}; keys.forEach((k) => { on[k.key] = k.states.length - 1; });
  const live = L.simulate(p, on);
  assert.ok(live.wires.size > off.wires.size, 'switching on powers more wires');
  assert.ok(live.loads.size > off.loads.size, 'switching on runs more loads');
  assert.deepStrictEqual(live.shorts, [], 'the example has no shorts');
  const blown = {}; ['fuse_maxi|F1', 'fuse_maxi|F2', 'fuse_maxi|F3'].forEach((k) => { blown[k] = 1; });
  assert.ok(L.simulate(p, { ...on, ...blown }).wires.size < live.wires.size, 'blown fuses cut power');
}

// fuse schedule and load budget
{
  const p = sample(), sch = L.schedule(p);
  assert.ok(sch.fuses.length >= 3 && sch.fuses.every((f) => f.status !== 'over'), 'example fuses are within rating');
  assert.ok(sch.supplies.length >= 1, 'supplies are listed');
  assert.ok(L.projectChecks(p).every((c) => c.level !== 'error'), 'no project-level errors');
}

// build lists
{
  const p = sample();
  const cut = L.cutList(p), rows = cut.flatMap((h) => h.rows);
  assert.strictEqual(rows.length, L.wireList(p).length, 'cut list has every wire');
  assert.ok(rows.every((r) => !r.length || r.cut >= r.length), 'cut length includes the allowance');
  const conn = L.connectorTables(p);
  assert.ok(conn.some((c) => c.series === 'Deutsch DT' && c.mate), 'connector table shows series and mate');
  assert.strictEqual(L.wireLabels(p).length, L.wireList(p).length * 2, 'a label for each end');
  assert.ok(L.costedBom(p).parts.length > 0, 'costed BOM');
  assert.ok(L.locations(p).length > 0, 'locations list');
  const pack = L.buildPackHTML(p, {});
  assert.ok(pack.includes('class="pack"') && pack.includes('Cut lists by harness') && pack.length > 10000, 'build pack HTML');
}

// formboard
{
  const p = sample(), h = p.harnesses[1];
  const fb = L.formboard(p, h);
  assert.ok(fb.layout.nodes.length > 2 && fb.layout.branches.length > 1, 'formboard layout made');
  fb.layout.branches.forEach((b) => { b.length = 250; });
  const changed = L.applyFormboardLengths(p, h, 50);
  assert.ok(changed > 0 || (changed && changed.length), 'routed lengths copied to the wires');
  assert.ok(L.exportFormboardDXF(p, h).includes('SECTION'), 'formboard DXF');
}

// import and export
{
  const p = sample();
  assert.ok(L.exportDXF(L.view(p, 0)).includes('ENTITIES'), 'DXF export');
  assert.ok(L.shareHTML(p).includes('<svg'), 'share page');
  if (L.hasYAML) {
    const y = L.exportWireViz(p);
    assert.ok(/connectors:/.test(y) && /cables:/.test(y), 'WireViz YAML');
    const q = L.newDoc('wv');
    L.importWireViz(q, y);
    assert.ok(L.wireList(q).length > 0, 'WireViz YAML imports back');
  }
  const q = L.newDoc('csv');
  const r = L.importWireList(q, 'name,from,to,colour,gauge,length\nW1,BAT1:+,F1:1,red,6.0,0.3\nW2,F1:2,H1:1,brown/red,1.0,2\n');
  const wl = L.wireList(q);
  assert.strictEqual(wl.length, 2, 'CSV wire list imports two wires');
  assert.ok(wl.some((x) => x.tracer === 'red' || /NR|Brown/.test(x.code + x.colour)), 'tracer colour parsed');
  assert.ok(r, 'import reports what it did');
}

// 0.4: circuit solver, fault finding, planning, starter circuits, tidy routing, PDF
{
  const p = sample();
  const sol = L.solveCircuit(p);
  assert.ok(sol.ok && sol.loads.length > 0, 'the example solves');
  sol.loads.forEach((x) => assert.ok(x.volts >= 0 && x.volts < 16, `${x.ref}: sensible voltage ${x.volts}`));
  assert.ok(L.loadVoltages(p).length > 0, 'voltage at each load');
  const targets = L.faultTargets(p);
  assert.ok(targets.length > 0, 'fault targets');
  L.FAULT_SYMPTOMS.forEach((sy) => {
    const f = L.faultFind(p, targets.find((x) => x.kind === 'load').ref, sy.id);
    assert.ok(f.steps.length > 0, `fault sheet "${sy.id}" has steps`);
    assert.ok(L.faultSheetHTML(f, { project: p }).includes('<'), 'fault sheet renders');
  });
  const v = L.views(p)[1];
  assert.ok(L.suggestColours(p, v.sheet.id, v.wires[0]).suggestions.length > 0, 'colour suggestions');
  const sl = L.shoppingList(p, { cable: [{ gauge: '0.75', colour: 'black', metres: 100 }], items: [] });
  assert.ok(sl.cable.length > 0 && sl.parts.length > 0, 'shopping list');
  const w0 = v.wires[0];
  w0.build = L.setBuild(w0, { cut: true, test: 'pass' });
  assert.ok(L.buildProgress(p).harnesses.some((h) => h.cut > 0), 'build progress counts a cut wire');
  // starter circuits draw cleanly on an empty sheet
  L.templateList().forEach((tp) => {
    const b = L.templateBlock(tp.id, p);
    const ids = new Set(b.parts.map((x) => x.id));
    b.wires.forEach((w) => assert.ok(ids.has(w.from.part) && ids.has(w.to.part), `${tp.id}: wire ends on its own parts`));
  });
  // tidy routing keeps every wire connected and square
  const q = sample(), tv = L.view(q, 1);
  const routed = L.tidyWires(tv, []);
  assert.ok(routed > 0, 'tidy routes wires');
  tv.wires.forEach((w) => {
    const pts = L.wirePoints(tv, w);
    assert.ok(pts, `${w.name}: still connected`);
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y, `${w.name}: square corners`);
  });
  // PDF: a valid file with bookmarks, links and a correct cross-reference table
  const pdf = Buffer.from(L.projectPDF(p, { date: '2026-11-10' })).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF'), 'PDF header and trailer');
  assert.ok(pdf.includes('/Outlines') && pdf.includes('/Subtype /Link'), 'PDF has bookmarks and links');
  const xref = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  const rows = pdf.slice(xref).split('\n').slice(3).filter((r) => / 00000 n /.test(r));
  rows.forEach((r, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, Number(r.slice(0, 10))), `PDF object ${i + 1} offset`));
  assert.strictEqual(pdf.match(/\/Type \/Page /g).length, 3 + 5, 'three sheets and five table pages');
  // disclaimers
  assert.strictEqual(L.disclaimerFor(p).mains, false, 'vehicle projects get the general note');
  p.settings.projectType = 'household';
  assert.ok(L.disclaimerFor(p).mains && L.exportSVG(L.view(p, 0)).includes('BS 7671'), 'household drawings carry the disclaimer');
}

// 0.4: household and factory wiring (guidance checks, not certification)
{
  const tplProject = (id, type) => { const b = L.templateBlock(id), p = L.newDoc(id); L.applyProjectType(p, type); p.sheets[0].parts = b.parts; p.sheets[0].wires = b.wires; return p; };
  const rules = (list) => list.map((c) => c.rule).filter(Boolean);
  // a sensible consumer unit raises no errors or warnings
  const h = tplProject('cu-rcbo', 'household'), hv = L.view(h, 0);
  const hc = L.householdChecks(h);
  assert.strictEqual(hc.circuits.length, 4, 'four circuits found');
  const ring = hc.circuits.find((c) => c.kind === 'ring');
  assert.ok(ring && ring.ring, 'the ring is a closed loop');
  assert.ok(!hc.out.some((c) => c.level !== 'info'), 'the starter consumer unit has no errors: ' + hc.out.filter((c) => c.level !== 'info').map((c) => c.text).join('; '));
  assert.ok(L.validate(h).every((c) => !/has no earth return|guide figure/.test(c.text)), 'vehicle cable rules are not applied to household projects');
  assert.strictEqual(L.reportRows(h, 'circuits').length, 5, 'circuit schedule has a row per circuit');
  // breaking the ring is an error
  const close = hv.wires.find((w) => w.to.part === ring.dev.p.id && w.to.pin === 'out');
  hv.wires.splice(hv.wires.indexOf(close), 1);
  assert.ok(rules(L.householdChecks(h).out).includes('A1-RING-CLOSED'), 'an open ring is found');
  hv.wires.push(close);
  // a socket circuit without a 30 mA RCD, a long thin radial, and a TT supply without RCDs
  const cb = hv.parts.find((p) => p.type === 'rcbo' && p.props.circuit === 'ring');
  cb.type = 'mcb';
  assert.ok(rules(L.householdChecks(h).out).includes('A2-RCD-SOCKETS'), 'sockets without RCD protection are found');
  const lights = hv.parts.find((p) => p.type === 'rcbo' && p.props.circuit === 'lighting');
  hv.wires.filter((w) => w.circuit === 'Lights').forEach((w) => { w.length = '60'; });
  lights.props.rating = '32'; lights.props.circuit = '';
  assert.ok(rules(L.householdChecks(h).out).includes('A3-ZS'), 'a long circuit on a big breaker fails the earth loop check');
  hv.parts.find((p) => p.type === 'supply_cutout').props.earthing = 'TT';
  assert.ok(rules(L.householdChecks(h).out).includes('A3-TT-RCD'), 'TT circuits need RCDs');
  assert.ok(L.disclaimerFor(h).mains && L.exportSVG(hv).includes('BS 7671'), 'household drawings carry the disclaimer');
  // loads library
  assert.ok(L.APPLIANCES.length > 10 && L.MACHINES.length > 5, 'loads library');
  assert.ok(Math.abs(L.motorFLC(2.2, 3) - 5) < 0.2, 'three-phase full-load current estimate');
  assert.strictEqual(L.rateCable({ gauge: '2.5', method: 'C' }).iz, 27, 'cable rating from the table');
  assert.ok(L.rateCable({ gauge: '2.5', method: 'C', insul: 'surrounded', length: '2' }).iz < 14, 'insulation halves the rating');

  // factory: the starter works in the live test, and a wrong setting is found
  const f = tplProject('dol-starter', 'factory'), fv = L.view(f, 0);
  assert.deepStrictEqual(L.factoryChecks(f).filter((c) => c.level !== 'info').map((c) => c.text), [], 'the starter has no errors');
  const start = fv.parts.find((p) => p.type === 'pb_start'), k = fv.parts.find((p) => p.type === 'contactor');
  assert.ok(L.simulate(f, { [L.partKey(start)]: 1 }).relays.has(L.partKey(k)), 'pressing start pulls in the contactor');
  assert.ok(!L.simulate(f, {}).relays.has(L.partKey(k)), 'the contactor is off at rest');
  const aux = fv.parts.find((p) => p.type === 'aux_contact');
  const on = L.buildNet(f, { relays: new Set([L.partKey(k)]), switches: 'state', state: {} });
  assert.strictEqual(on.uf.find(on.k(fv.sheet, aux.id, '1')), on.uf.find(on.k(fv.sheet, aux.id, '2')), 'the hold-in contact follows its coil');
  fv.parts.find((p) => p.type === 'mpcb').props.setting = '9';
  start.props.colour = 'red';
  fv.wires.find((w) => w.tracer === 'yellow').tracer = '';
  const fr = rules(L.factoryChecks(f));
  ['B2-OVERLOAD', 'B1-PB', 'B1-COLOURS'].forEach((r) => assert.ok(fr.includes(r), `factory check ${r}`));
  assert.ok(L.reportRows(f, 'motors').length === 2 && L.reportRows(f, 'plcio').length === 1, 'motor and PLC lists');
  // wire numbers by potential: the three wires either side of the hold-in contact share two numbers
  L.numberByPotential(f);
  const names = new Set(fv.wires.filter((w) => [w.from.part, w.to.part].includes(aux.id)).map((w) => w.name));
  assert.strictEqual(names.size, 2, 'wires on one potential share a number');
  // the hold-in contact keeps the motor running after start is released, and stop drops it out
  const motor = fv.parts.find((p) => p.type === 'motor3'), stop = fv.parts.find((p) => p.type === 'pb_stop');
  const pressed = L.simulate(f, { [L.partKey(start)]: 1 });
  assert.ok(pressed.loads.has(motor.id), 'the motor runs from the L1, L2 and L3 labels');
  const held = L.simulate(f, {}, { relays: pressed.relays });
  assert.ok(held.relays.has(L.partKey(k)) && held.loads.has(motor.id), 'the hold-in contact latches');
  assert.ok(!L.simulate(f, { [L.partKey(stop)]: 1 }, { relays: held.relays }).relays.has(L.partKey(k)), 'stop drops the contactor out');
  {
    // household: the light switch turns the lights off but not the smoke alarm
    const hcu = tplProject('cu-rcbo', 'household'), hv = L.view(hcu, 0);
    const sw = hv.parts.find((p) => p.type === 'switch_light'), sa = hv.parts.find((p) => p.type === 'smoke_alarm');
    const lights = hv.parts.filter((p) => p.type === 'light').map((p) => p.id);
    assert.ok(lights.every((id) => L.simulate(hcu, {}).loads.has(id)), 'lights run with the switch on');
    const off = L.simulate(hcu, { [L.partKey(sw)]: 1 });
    assert.ok(lights.every((id) => !off.loads.has(id)) && off.loads.has(sa.id), 'the switch turns off the lights, not the smoke alarm');
  }
  const fpdf = Buffer.from(L.projectPDF(f, { tables: ['motors', 'terminals', 'plcio'] })).toString('latin1');
  assert.ok(fpdf.includes('/Outlines'), 'factory PDF builds');
}

// ---------------------------------------------------------------------------
// Electronics: boards, checks between boards, power budget, signals, templates
// ---------------------------------------------------------------------------
{
  const pins = (type) => L.resolved({}, { type, props: {} }).pins;
  // every header pin is drawn, in the maker's count
  [['arduino_uno_r3', 32], ['arduino_nano', 30], ['rpi_header', 40], ['esp32_devkitc', 38], ['esp32_s3_devkitc1', 44]].forEach(([t, count]) => {
    assert.strictEqual(pins(t).length, count, `${t}: ${count} header pins`);
    assert.ok(/^Pinout from .+ documentation; check against your board's revision\.$/.test(L.LIBRARY[t].note), `${t}: part note`);
    assert.ok(/^https:\/\//.test(L.LIBRARY[t].src), `${t}: source link`);
  });
  // Raspberry Pi: physical pin numbers, odd pins on the left, and GPIO names find the right pin
  const pi = pins('rpi_header');
  assert.deepStrictEqual(pi.filter((x) => x.k === 'gnd').map((x) => +x.id).sort((a, c) => a - c), [6, 9, 14, 20, 25, 30, 34, 39], 'Pi ground pins');
  assert.ok(pi.filter((x) => +x.id % 2).every((x) => x.x === 0), 'Pi odd pins on the left');
  const e = L.newDoc('elec');
  L.applyProjectType(e, 'electronics');
  const v = L.view(e, 0);
  const uno = L.addPart(v, 'arduino_uno_r3', { x: 0, y: 0, props: { mA: '50' } });
  const esp = L.addPart(v, 'esp32_devkitc', { x: 400, y: 0 });
  const rpi = L.addPart(v, 'rpi_header', { x: 800, y: 0 });
  assert.strictEqual(L.addWire(v, `${rpi.label}:GPIO17`, `${uno.label}:D7`).from.pin, '11', 'GPIO17 is Pi pin 11');
  v.wires.length = 0;
  // GND is the board's earth return; 5V and VIN are its supply pins
  const b = L.behaviour(v, uno);
  assert.ok(b.kind === 'load' && b.earth.includes('GND') && b.power.includes('VIN') && !b.power.includes('3V3'), 'a board is a load returned on GND');
  // TX to TX is a crossover mistake; TX to RX is right
  L.addWire(v, `${uno.label}:TX`, `${esp.label}:TX`, { signal: 'uart_tx' });
  const tx = L.validate(e).filter((c) => /both TX/.test(c.text));
  assert.strictEqual(tx.length, 1, 'TX wired to TX is flagged');
  assert.strictEqual(tx[0].level, 'warn', 'TX to TX is a warning');
  v.wires[0].to.pin = 'RX';
  assert.ok(!L.validate(e).some((c) => /both (TX|RX)/.test(c.text)), 'TX to RX is not flagged');
  assert.ok(L.validate(e).some((c) => /grounds are not joined/.test(c.text)), 'a signal with no ground between the boards is flagged');
  // 5 V into a 3.3 V board
  const ps = L.addPart(v, 'dc_supply', { x: -200, y: 0, props: { volts: '5V', amps: '1A' } });
  L.addWire(v, `${ps.label}:+`, `${rpi.label}:GPIO4`);
  assert.ok(L.validate(e).some((c) => c.level === 'error' && /3\.3 V pin/.test(c.text) && c.part === rpi.id), '5 V on a Pi GPIO pin is an error');
  // the checks only run in electronics and mixed projects
  e.settings.projectType = 'vehicle';
  assert.ok(!L.validate(e).some((c) => /both TX|3\.3 V pin/.test(c.text)), 'vehicle projects skip the electronics checks');
  e.settings.projectType = 'electronics';
  // power budget: a 5 V supply feeds the UNO, whose 3V3 output feeds a sensor
  v.wires.length = 0;
  const s1 = L.addPart(v, 'module_i2c', { x: 200, y: 400, props: { mA: '2' } });
  const s2 = L.addPart(v, 'module_i2c', { x: 200, y: 600, props: { mA: '10' } });
  [[ps, '+', uno, '5V'], [ps, '-', uno, 'GND'], [uno, '5V', s1, 'VCC'], [uno, 'GND', s1, 'GND'], [uno, '3V3', s2, 'VCC'], [uno, 'GND.2', s2, 'GND'], [uno, 'A4', s1, 'SDA'], [uno, 'A5', s1, 'SCL']]
    .forEach(([a, ap, c, cp]) => L.addWire(v, `${a.label}:${ap}`, `${c.label}:${cp}`));
  const pw = L.electronicsPower(e);
  const main = pw.find((x) => x.supply === ps.label), r3 = pw.find((x) => x.supply === uno.label && x.pin === '3V3');
  assert.strictEqual(main.load, 62, 'the 5 V rail carries the UNO (50 mA + 10 mA from its 3V3) and the sensor (2 mA)');
  assert.strictEqual(main.rating, 1000, 'the supply rating is its 1A');
  assert.strictEqual(r3.rating, 50, 'the UNO 3V3 rating is 50 mA');
  assert.strictEqual(r3.load, 10, 'the 3V3 rail feeds the second sensor');
  assert.ok(L.REPORTS.includes('power'), 'power is a report');
  const rows = L.reportRows(e, 'power');
  assert.strictEqual(rows[0][1], 'Supply', 'power report header');
  assert.strictEqual(rows.length, 1 + pw.length, 'one row per rail');
  assert.ok(!L.validate(e).some((c) => c.level !== 'info' && c.part === ps.id), 'a DC supply needs no fuse and its − counts as ground');
  // the wire list carries the signal in electronics projects only
  v.wires[6].signal = 'i2c_sda';
  const wr = L.reportRows(e, 'wires');
  assert.strictEqual(wr[0][wr[0].indexOf('Circuit') + 1], 'Signal', 'Signal column after Circuit');
  assert.ok(wr.some((r) => r.includes('I2C SDA')), 'signal name in the wire list');
  assert.ok(!L.reportRows(sample(), 'wires')[0].includes('Signal'), 'vehicle wire lists have no Signal column');
  assert.ok(L.SIGNALS.some((x) => x.id === 'can_h') && L.SIGNALS.some((x) => x.id === 'rs485_a'), 'signal list');
  // connector series for electronics, with their own cavity names where they have them
  ['jst_xh', 'jst_ph', 'jst_sh', 'kk254', 'microfit3', 'minifit_jr', 'xt60', 'barrel_5521', 'usbc_power', 'm8', 'm12a', 'screw_50'].forEach((id) => assert.ok(L.SERIES.some((x) => x.id === id), `series ${id}`));
  const m8 = L.addPart(v, 'conn', { x: 0, y: 900, props: { series: 'm8', ways: 3 } });
  assert.deepStrictEqual(L.resolved(v, m8).pins.map((x) => x.id), ['1', '3', '4'], 'M8 3-pin uses cavities 1, 3 and 4');
  // the starter circuits come out clean
  L.templateList('electronics').forEach((tp) => {
    const q = L.newDoc('t');
    L.applyProjectType(q, 'electronics');
    const blk = L.templateBlock(tp.id, q), tv = L.view(q, 0);
    blk.parts.forEach((x) => { assert.ok(x.x % 10 === 0 && x.y % 10 === 0, `${tp.id}: ${x.label || x.type} on the grid`); tv.parts.push(x); });
    blk.wires.forEach((x) => tv.wires.push(x));
    assert.deepStrictEqual(L.validate(q).filter((c) => c.level !== 'info').map((c) => c.text), [], `${tp.id}: no warnings`);
  });
  assert.ok(L.templateList('electronics').length >= 2, 'electronics starter circuits');
}

// a custom component with real parts inside (relay and fuse box): trace, live test and fuse loads go through it
{
  const q = L.newDoc('inside'), v = L.view(q, 0);
  q.customParts.push({ id: 'c_box', custom: true, cat: 'My components', name: 'Relay box', prefix: 'FB', w: 80, h: 80,
    props: [{ k: 'f1', l: 'F1', d: '' }, { k: 'f2', l: 'F2', d: '' }],
    pins: [{ id: 'B+', x: 0, y: 40 }, { id: 'F1', x: 80, y: 20 }, { id: 'K OUT', x: 80, y: 40 }, { id: 'K SW', x: 80, y: 60 }, { id: 'K GND', x: 80, y: 80 }],
    shapes: [{ t: 'rect', x: 10, y: 0, width: 60, h: 80 }],
    inside: { parts: [{ id: 'F1', type: 'fuse', props: { rating: '{f1}' } }, { id: 'F2', type: 'fuse', props: { rating: '{f2}' } }, { id: 'K', type: 'relay4' }],
      links: [['B+', 'F1.1'], ['B+', 'F2.1'], ['F1.2', 'F1'], ['F2.2', 'K.30'], ['K.87', 'K OUT'], ['K.86', 'K SW'], ['K.85', 'K GND']] } });
  const bat = L.addPart(v, 'battery', { x: 0, y: 0 }), box = L.addPart(v, 'c_box', { x: 100, y: 0, props: { f1: '5A', f2: '15A' } });
  const sw = L.addPart(v, 'switch_spst', { x: 300, y: 0 }), la = L.addPart(v, 'lamp', { x: 400, y: 0, props: { watts: '55W' } }), lb = L.addPart(v, 'lamp', { x: 400, y: 100, props: { watts: '21W' } }), g = L.addPart(v, 'ground_chassis', { x: 500, y: 0 });
  let wn = 0; const W = (a, ap, b, bp, gauge = '1.0') => v.wires.push({ id: 'iw' + (++wn), name: 'IW' + wn, from: { part: a.id, pin: ap }, to: { part: b.id, pin: bp }, colour: 'R', gauge, length: '1' });
  W(bat, '+', box, 'B+', '6.0'); W(bat, '-', g, 'G', '6.0'); W(bat, '+', sw, '1'); W(sw, '2', box, 'K SW'); W(box, 'K GND', g, 'G');
  W(box, 'K OUT', la, '1', '0.5'); W(la, '2', g, 'G'); W(box, 'F1', lb, '1'); W(lb, '2', g, 'G');
  assert.deepStrictEqual(L.insideParts(v, box).parts.map((x) => x.label), [box.label + '/F1', box.label + '/F2', box.label + '/K'], 'inside parts take the box reference');
  assert.deepStrictEqual([...L.simulate(q, {}).loads].sort(), [lb.id], 'spare fuse output is live, relay output is not');
  const on = L.simulate(q, { [L.partKey(sw)]: 1 });
  assert.ok(on.loads.has(la.id) && on.relays.has('relay4|' + box.label + '/K'), 'switch pulls the relay in the box and lights the lamp');
  const sc = L.schedule(q), f2 = sc.fuses.find((f) => f.ref === box.label + '/F2');
  assert.ok(f2 && f2.rating === 15 && f2.part === box.id && f2.loads.some((x) => x.ref === la.label), 'fuse inside the box carries the lamp load');
  assert.ok(L.validate(q).some((c) => c.text.includes(box.label + '/F2 (15A) feeds IW6')), 'fuse inside the box is checked against the wire it feeds');
}

// editing a custom component keeps its circuit: wires follow renamed pins, only wires on removed pins are reported
{
  const q = L.newDoc('edit'), v = L.view(q, 0);
  const d1 = { id: 'c_sw', custom: true, cat: 'My components', name: 'Panel', prefix: 'S', w: 60, h: 40, rev: 1, pins: [{ id: '1', x: 0, y: 20 }, { id: '2', x: 60, y: 20 }, { id: '3', x: 60, y: 40 }], shapes: [{ t: 'rect', x: 10, y: 0, width: 40, h: 40 }] };
  L.updateCustomPart(q, d1);
  const sp = L.addPart(v, 'c_sw', { x: 0, y: 0 }), la = L.addPart(v, 'lamp', { x: 200, y: 0 }), lb = L.addPart(v, 'lamp', { x: 200, y: 100 });
  v.wires.push({ id: 'e1', name: 'E1', from: { part: sp.id, pin: '2' }, to: { part: la.id, pin: '1' } }, { id: 'e2', name: 'E2', from: { part: lb.id, pin: '1' }, to: { part: sp.id, pin: '3' } });
  const d2 = { ...d1, rev: 2, pins: [{ id: 'IN', x: 0, y: 20 }, { id: 'OUT', x: 60, y: 20 }], renames: [{ rev: 2, map: { 1: 'IN', 2: 'OUT' } }] };
  const lost = L.updateCustomPart(q, d2);
  assert.strictEqual(v.wires[0].from.pin, 'OUT', 'wire follows the renamed pin');
  assert.deepStrictEqual(lost.map((x) => x.wire.id), ['e2'], 'only the wire on the removed pin is reported');
  // a later rename is applied once, even when the project is updated again
  const d3 = { ...d2, rev: 3, pins: [{ id: 'IN', x: 0, y: 20 }, { id: '1', x: 60, y: 20 }], renames: [...d2.renames, { rev: 3, map: { OUT: '1' } }] };
  L.updateCustomPart(q, d3); L.updateCustomPart(q, d3);
  assert.strictEqual(v.wires[0].from.pin, '1', 'renames apply once, in order');
}

// a custom switch with its own positions works in the live test and fault finding
{
  const q = L.newDoc('keysw'), v = L.view(q, 0);
  L.updateCustomPart(q, { id: 'c_key', custom: true, cat: 'My components', name: 'Key', prefix: 'S', w: 60, h: 60,
    pins: [{ id: '5', x: 0, y: 20 }, { id: '1', x: 60, y: 20 }, { id: '4', x: 60, y: 40 }], shapes: [{ t: 'rect', x: 10, y: 0, width: 40, h: 60 }],
    positions: [{ name: 'Off', joins: [] }, { name: 'Run', joins: [['5', '1']] }, { name: 'Start', joins: [['5', '1'], ['5', '4']] }, { name: 'Bad', joins: [['5', 'nope']] }] });
  const bat = L.addPart(v, 'battery'), f = L.addPart(v, 'fuse', { props: { rating: '10A' } }), key = L.addPart(v, 'c_key'), la = L.addPart(v, 'lamp'), lb = L.addPart(v, 'lamp'), g = L.addPart(v, 'ground_chassis');
  [[bat, '+', f, '1'], [f, '2', key, '5'], [key, '1', la, '1'], [key, '4', lb, '1'], [la, '2', g, 'G'], [lb, '2', g, 'G'], [bat, '-', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
  const st = L.partStates(v, key);
  assert.deepStrictEqual(st.states, ['Off', 'Run', 'Start', 'Bad'], 'custom switch positions');
  assert.strictEqual(L.simulate(q, {}).loads.size, 0, 'nothing runs with the key off');
  const run = L.simulate(q, { [st.key]: 1 }), start = L.simulate(q, { [st.key]: 2 });
  assert.ok(run.loads.has(la.id) && !run.loads.has(lb.id) && start.loads.has(lb.id), 'each position joins its own pins');
  assert.strictEqual(L.simulate(q, { [st.key]: 3 }).loads.size, 0, 'joins to pins that are not there are ignored');
  assert.ok(L.poweringState(q, lb.id)[st.key] === 2, 'fault finding finds the start position');
  const inv = () => L.buildNet(q, { switches: 'open', relays: 'open', protect: false }).inv;
  const find = (p) => inv().find((it) => it.p.id === p.id);
  assert.deepStrictEqual(L.blindParts(q, find(lb)), [], 'a load that can run has nothing blind in its way');

  // the same key switch without positions feeding a relay coil: the app says it cannot see through it
  L.updateCustomPart(q, { id: 'c_blind', custom: true, cat: 'My components', name: 'Key (no positions)', prefix: 'S', w: 60, h: 60,
    pins: [{ id: '5', x: 0, y: 20 }, { id: '1', x: 60, y: 20 }], shapes: [{ t: 'rect', x: 10, y: 0, width: 40, h: 60 }] });
  const kb = L.addPart(v, 'c_blind'), k = L.addPart(v, 'relay4'), m = L.addPart(v, 'motor'), lc = L.addPart(v, 'lamp'), md = L.addPart(v, 'module');
  [[f, '2', kb, '5'], [kb, '1', k, '86'], [k, '85', g, 'G'], [f, '2', k, '30'], [k, '87', m, L.resolved(v, m).pins[0].id], [m, L.resolved(v, m).pins[1].id, g, 'G'], [lc, '2', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
  assert.strictEqual(L.poweringState(q, find(m)), null, 'no switch setting runs the motor');
  assert.deepStrictEqual(L.blindParts(q, find(m)).map((x) => [x.ref, x.custom]), [[kb.label, true]], 'because the relay coil is fed through a custom part with no positions');
  assert.deepStrictEqual(L.blindParts(q, find(lc)), [], 'a lamp with no feed at all is not blamed on it');
  const mp = L.resolved(v, md).pins;
  L.addWire(v, `${f.label}:2`, `${md.label}:${mp[0].id}`); L.addWire(v, `${md.label}:${mp[3].id}`, `${lc.label}:1`);
  assert.deepStrictEqual(L.blindParts(q, find(lc)).map((x) => [x.ref, x.custom]), [[md.label, false]], 'a lamp fed from a control module is put down to the module');
}

// whole-number fields are kept in range, whatever the file says
{
  const q = L.newDoc('ints'), v = L.view(q, 0);
  const fb = L.addPart(v, 'fuse_box'), ic = L.addPart(v, 'ic');
  fb.props.ways = 1e9; assert.strictEqual(L.resolved(v, fb).props.ways, 24, 'ways capped at the field maximum');
  fb.props.ways = '3'; assert.strictEqual(L.resolved(v, fb).pins.length, 4, 'ways as text');
  ic.props.pins = '8'; assert.strictEqual(L.resolved(v, ic).pins.length, 8, 'pins as text is a number, not "80"');
  fb.props.ways = 'lots'; assert.strictEqual(L.resolved(v, fb).props.ways, 6, 'nonsense falls back to the default');
}

// finding a switch state stays quick on a big project: only switches that reach the load are tried
{
  const q = L.newDoc('big'), v = L.view(q, 0);
  const bat = L.addPart(v, 'battery'), g = L.addPart(v, 'ground_chassis');
  for (let i = 0; i < 40; i++) {
    const s = L.addPart(v, 'switch_spst'), la = L.addPart(v, 'lamp');
    L.addWire(v, `${bat.label}:+`, `${s.label}:1`); L.addWire(v, `${s.label}:2`, `${la.label}:1`); L.addWire(v, `${la.label}:2`, `${g.label}:G`);
  }
  const dead = L.addPart(v, 'lamp'); L.addWire(v, `${dead.label}:2`, `${g.label}:G`);
  const t0 = Date.now();
  assert.strictEqual(L.poweringState(q, dead.id), null, 'an unfed lamp has no powering state');
  assert.ok(Date.now() - t0 < 1500, `unfed lamp search took ${Date.now() - t0} ms`);
  const last = v.parts.filter((x) => x.type === 'lamp')[39];
  assert.ok(L.poweringState(q, last.id), 'a switched lamp still finds its switch');
}

// earth colour: earths in black (Lucas), and plain black kept for earths
{
  const q = L.newDoc('earthcol'), v = L.view(q, 0);
  const bat = L.addPart(v, 'battery'), la = L.addPart(v, 'lamp'), g = L.addPart(v, 'ground_chassis');
  const feed = L.addWire(v, `${bat.label}:+`, `${la.label}:1`, { colour: 'black' });
  const ret = L.addWire(v, `${la.label}:2`, `${g.label}:G`, { colour: 'red' });
  const ec = () => L.validate(q).filter((c) => c.rule === 'EARTH-COLOUR');
  assert.deepStrictEqual(ec().map((c) => [c.wire, c.level]).sort(), [[feed.id, 'warn'], [ret.id, 'info']].sort(), 'a black feed and a red earth are both found');
  feed.colour = 'brown'; ret.colour = 'black';
  assert.strictEqual(ec().length, 0, 'brown feed and black earth are fine');
  ret.tracer = 'black';
  assert.ok(L.validate(q).some((c) => c.rule === 'TRACER-SAME' && c.wire === ret.id), 'a tracer the same colour as the wire is found');
  delete ret.tracer;
  q.settings.projectType = 'household';
  ret.colour = 'red';
  assert.strictEqual(ec().length, 0, 'not applied outside vehicle projects');
}

// live test: a timer that has run out keeps its relay out; the current path of a load; flow direction
{
  const q = L.newDoc('timer'), v = L.view(q, 0);
  const bat = L.addPart(v, 'battery'), f = L.addPart(v, 'fuse', { props: { rating: '10A' } }), sw = L.addPart(v, 'switch_spst'), k = L.addPart(v, 'timer_relay'), la = L.addPart(v, 'lamp', { props: { watts: '24W' } }), lb = L.addPart(v, 'lamp'), g = L.addPart(v, 'ground_chassis');
  [[bat, '+', f, '1'], [f, '2', sw, '1'], [sw, '2', k, '86'], [k, '85', g, 'G'], [f, '2', k, '30'], [k, '87', la, '1'], [la, '2', g, 'G'], [f, '2', lb, '1'], [lb, '2', g, 'G'], [bat, '-', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
  const on = { [L.partKey(sw)]: 1 }, kk = L.partKey(k);
  const s1 = L.simulate(q, on);
  assert.ok(s1.coils.has(kk) && s1.relays.has(kk) && s1.loads.has(la.id), 'timer relay pulls in with its coil powered');
  const s2 = L.simulate(q, on, { off: new Set([kk]) });
  assert.ok(s2.coils.has(kk) && !s2.relays.has(kk) && !s2.loads.has(la.id), 'a timer that has run out drops its contacts');
  const sol = L.solveCircuit(q, on);
  const path = L.currentPath(sol, v.sheet.id, la.id);
  const names = new Set([...path.wires].map((id) => v.wires.find((w) => w.id === id).name));
  ['W1', 'W5', 'W6', 'W7', 'W10', 'W3', 'W4', 'W2'].forEach((n) => assert.ok(names.has(n), `lamp path has ${n}: ${[...names]}`));
  assert.ok(!names.has('W8') && !names.has('W9'), 'the other lamp is not on the path');
  assert.ok(path.parts.has(k.id) && path.parts.has(sw.id) && path.parts.has(f.id), 'relay, its switch and the fuse are on the path');
  assert.ok(!L.currentPath(sol, v.sheet.id, lb.id), 'an unrated lamp draws nothing, so has no path');
  const sol2 = L.solveCircuit(q, on, { assumeUnrated: 0.1 });
  assert.ok(L.currentPath(sol2, v.sheet.id, lb.id), 'with a nominal current it has one');
  const w1 = sol.wires.find((x) => x.name === 'W1'), w10 = sol.wires.find((x) => x.name === 'W10');
  assert.ok(w1.dir === 1 && w10.dir === -1, 'current flows out of the battery + and back into its −');
  // the relay coil has a current path of its own (clicked in the live test)
  const cp = L.currentPath(sol, v.sheet.id, k.id);
  assert.ok(cp && cp.parts.has(sw.id) && cp.wires.size >= 4, 'relay coil path goes through its switch');

  // timer relays in time: pulse (the default), on-delay and off-delay
  const none = new Set(), coil = new Set([kk]);
  assert.deepStrictEqual(L.behaviour(v, k).timer, { ms: 30000, mode: 'pulse' });
  assert.strictEqual(L.parseDelay('500 ms'), 500); assert.strictEqual(L.parseDelay('2min'), 120000); assert.strictEqual(L.parseDelay('1.5'), 1500);
  let mem = new Map();
  let r = L.timerStep(q, mem, coil, 1000);
  assert.ok(!r.off.has(kk) && r.left.get(kk) === 30000, 'pulse: on from the trigger');
  r = L.timerStep(q, mem, coil, 31000);
  assert.ok(r.off.has(kk) && !r.left.has(kk), 'pulse: off once the delay has run');
  r = L.timerStep(q, mem, none, 32000); r = L.timerStep(q, mem, coil, 33000);
  assert.ok(!r.off.has(kk) && r.left.get(kk) === 30000, 'pulse: starts again when triggered again');
  k.props.mode = 'delay_on'; k.props.delay = '5s'; mem = new Map();
  r = L.timerStep(q, mem, coil, 0);
  assert.ok(r.off.has(kk) && r.left.get(kk) === 5000, 'on-delay: held out at first');
  r = L.timerStep(q, mem, coil, 5000);
  assert.ok(!r.off.has(kk) && !r.left.size, 'on-delay: in after the delay');
  k.props.mode = 'delay_off'; mem = new Map();
  r = L.timerStep(q, mem, none, 0);
  assert.ok(!r.hold.size && !r.off.size, 'off-delay: nothing before it is triggered');
  r = L.timerStep(q, mem, coil, 1000); r = L.timerStep(q, mem, none, 2000);
  assert.ok(r.hold.has(kk) && r.left.get(kk) === 5000, 'off-delay: held in after the trigger goes');
  const s3 = L.simulate(q, {}, { hold: r.hold });
  assert.ok(!s3.coils.has(kk) && s3.relays.has(kk) && s3.loads.has(la.id), 'a held relay keeps its contacts closed without coil power');
  assert.ok(L.solveCircuit(q, {}, { hold: r.hold }).load(v.sheet.id, la.id).running, 'and the solver agrees');
  r = L.timerStep(q, mem, none, 7000);
  assert.ok(!r.hold.size && !r.left.size, 'off-delay: drops out after the delay');
  assert.ok(L.behaviour(v, L.addPart(v, 'flasher')).flasher, 'a flasher unit is marked as one');
}

// resistors pass current; a return through one counts as an earth; the alternator's D+ sinks the charge lamp
{
  [['470', 470], ['470R', 470], ['4k7', 4700], ['1kΩ', 1000], ['2.2 k', 2200], ['1M', 1e6], ['0R1', 0.1], ['10 ohm', 10], ['big', null]].forEach(([t, v]) => assert.strictEqual(L.parseOhms(t), v, `parseOhms ${t}`));
  const q = L.newDoc('res'), v = L.view(q, 0);
  const bat = L.addPart(v, 'battery'), sw = L.addPart(v, 'switch_spst'), la = L.addPart(v, 'lamp', { props: { watts: '24W' } }), r = L.addPart(v, 'resistor', { props: { value: '6R' } }), g = L.addPart(v, 'ground_chassis');
  const alt = L.addPart(v, 'alternator'), lc = L.addPart(v, 'lamp', { props: { watts: '2W' } }), pd = L.addPart(v, 'resistor', { props: { value: '10k' } }), lx = L.addPart(v, 'lamp', { props: { watts: '5W' } });
  [[bat, '+', sw, '1'], [sw, '2', la, '1'], [la, '2', r, '1'], [r, '2', g, 'G'], [bat, '-', g, 'G'],
    [sw, '2', lc, '1'], [lc, '2', alt, 'D+'], [alt, 'B+', bat, '+'], [alt, '-', g, 'G'],
    [bat, '+', pd, '1'], [pd, '2', g, 'G'], [bat, '+', lx, '1'], [lx, '2', bat, '+']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '0.5' }));
  const on = { [L.partKey(sw)]: 1 }, run = { ...on, [L.partKey(alt)]: 1 };
  assert.strictEqual(L.simulate(q, {}).loads.size, 0, 'nothing on with the switch open');
  const s1 = L.simulate(q, on);
  assert.ok(s1.loads.has(la.id), 'a lamp earthed through a resistor runs');
  assert.ok(s1.loads.has(lc.id), 'the charge lamp lights with the ignition on and the engine stopped');
  assert.ok(!s1.loads.has(lx.id) && !s1.shorts.length, 'a pull-down on the supply makes no earth of it, and no short');
  assert.ok(!L.simulate(q, run).loads.has(lc.id), 'and goes out when the engine runs');
  const sol = L.solveCircuit(q, on), ll = sol.load(v.sheet.id, la.id);
  assert.ok(ll.running && Math.abs(ll.volts - 6.2) < 0.5, `a 6 ohm lamp behind a 6 ohm resistor gets about half the battery: ${ll.volts}`);
  assert.ok(Math.abs(sol.load(v.sheet.id, lc.id).volts - 12) < 1, 'the charge lamp gets nearly the full voltage');
  assert.ok(L.currentPath(sol, v.sheet.id, la.id).parts.has(r.id), 'the resistor is on the lamp\'s current path');
}

// a fuse box can have one fuse blown; a control module can be a switch; sprung positions
{
  const q = L.newDoc('box'), v = L.view(q, 0);
  const bat = L.addPart(v, 'battery'), fb = L.addPart(v, 'fuse_box', { props: { ways: 3, ratings: '10A,10A,5A' } }), la = L.addPart(v, 'lamp'), lb = L.addPart(v, 'lamp'), g = L.addPart(v, 'ground_chassis');
  const md = L.addPart(v, 'module', { props: { left: 1, right: 2, names: 'IN,OUT L,OUT R', positions: 'Off:\nLeft: IN-OUT L\nRight: L1 to R2\nBoth (spring): IN-OUT L, IN-OUT R' } }), lc = L.addPart(v, 'lamp'), key = L.addPart(v, 'ignition_switch'), pb = L.addPart(v, 'switch_push_no');
  [[bat, '+', fb, 'IN'], [fb, 1, la, '1'], [fb, 2, lb, '1'], [la, '2', g, 'G'], [lb, '2', g, 'G'], [bat, '-', g, 'G'], [fb, 3, md, 'L1'], [md, 'R2', lc, '1'], [lc, '2', g, 'G']].forEach(([a, ap, b, bp]) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`, { gauge: '1.0', length: '1' }));
  const fs = L.partStates(v, fb);
  assert.deepStrictEqual(fs.states, ['All fuses OK', 'Fuse 1 blown', 'Fuse 2 blown', 'Fuse 3 blown']);
  assert.deepStrictEqual(fs.ways, ['1', '2', '3']);
  const all = L.simulate(q, {}), two = L.simulate(q, { [fs.key]: 2 });
  assert.ok(all.loads.has(la.id) && all.loads.has(lb.id), 'every way feeds its load with the fuses good');
  assert.ok(two.loads.has(la.id) && !two.loads.has(lb.id), 'fuse 2 blown takes out only its own load');
  assert.ok(L.buildNet(q, { switches: 'open', relays: 'open' }).uf.find(`${v.sheet.id}|${fb.id}|2`) === L.buildNet(q, { switches: 'open', relays: 'open' }).uf.find(`${v.sheet.id}|${fb.id}|IN`), 'the drawn nets still join every way');
  const ms = L.partStates(v, md);
  assert.deepStrictEqual(ms.states, ['Off', 'Left', 'Right', 'Both'], 'a module with switch positions is a switch');
  assert.deepStrictEqual(ms.spring, { 3: 2 }, 'a sprung position goes back to the resting one before it');
  assert.ok(!L.simulate(q, {}).loads.has(lc.id) && !L.simulate(q, { [ms.key]: 1 }).loads.has(lc.id) && L.simulate(q, { [ms.key]: 2 }).loads.has(lc.id), 'pins named by name or by id');
  assert.strictEqual(L.poweringState(q, lc.id)[ms.key], 2, 'fault finding finds the position');
  assert.deepStrictEqual(L.partStates(v, key).spring, { 3: 2 }, 'the key springs back from Start to Ignition');
  assert.deepStrictEqual(L.partStates(v, pb).spring, { 1: 0 }, 'a push button springs back');
  assert.strictEqual(L.positionsText(L.parsePositions('Off:\nStart (spring): 5-1, 5-4', ['5', '1', '4'])), 'Off:\nStart (spring): 5-1, 5-4', 'positions survive a round trip as text');
  md.props.positions = ''; assert.strictEqual(L.partStates(v, md), null, 'a module with no positions is not a switch');
}

// a line drawn as a wire has a dark edge under its colour
{
  const svg = L.shapeSVG({ t: 'line', x1: 0, y1: 0, x2: 10, y2: 0, wire: true, stroke: '#d3261c', w: 2.2 });
  assert.strictEqual((svg.match(/<line /g) || []).length, 2, 'wire line has an edge and a core');
  assert.ok(svg.includes('stroke="#262b28"') && svg.includes('stroke="#d3261c"'), 'edge then colour');
}

// fourth round: what would make it run, in harder cases; values and positions as people write them
{
  const q = L.newDoc('why'), v = L.view(q, 0);
  let n2 = 0;
  const add = (type, props) => { const p = L.addPart(v, type, { x: (n2 % 6) * 200, y: Math.floor(n2 / 6) * 160 }); n2++; Object.assign(p.props = p.props || {}, props || {}); return p; };
  const pins = (p) => L.resolved(v, p).pins.map((x) => x.id);
  const wire = (a, ap, b, bp) => L.addWire(v, `${a.label}:${ap}`, `${b.label}:${bp}`);
  const find = (p) => L.buildNet(q, { switches: 'open', relays: 'open', protect: false }).inv.find((it) => it.p.id === p.id);
  const bat = add('battery'), g = add('ground_chassis'), sw = add('switch_spst'), lamp = add('lamp'), alt = add('alternator');
  wire(bat, '-', g, 'G'); wire(bat, '+', sw, '1'); wire(sw, '2', lamp, '1'); wire(lamp, '2', alt, 'D+');
  // a charge warning lamp has no earth of its own: it returns through the alternator's D+
  let w = L.whyNotRunning(q, find(lamp), {});
  assert.ok(w.found && w.changes.length === 1 && w.changes[0].ref === sw.label, 'a charge lamp that earths through D+ can be explained');
  // a push button is named as a position that springs back
  const pb = add('switch_push_no'), horn = add('horn');
  wire(bat, '+', pb, '1'); wire(pb, '2', horn, pins(horn)[0]); wire(horn, pins(horn)[1], g, 'G');
  w = L.whyNotRunning(q, find(horn), {});
  assert.ok(w.found && w.changes[0].back === 0 && w.changes[0].value === 1, 'a sprung position says where it goes back to');
  assert.strictEqual(L.whyNotRunning(q, find(lamp), {}).changes[0].back, undefined, 'a plain switch does not');

  // a starter: battery on one pin all the time, the start signal through a custom part with no positions
  L.updateCustomPart(q, { id: 'c_key', custom: true, cat: 'My components', name: 'Key switch', prefix: 'S', w: 60, h: 60, pins: [{ id: '5', x: 0, y: 20 }, { id: '4', x: 60, y: 20 }], shapes: [] });
  L.updateCustomPart(q, { id: 'c_unit', custom: true, cat: 'My components', name: 'Radio', prefix: 'U', w: 60, h: 60, pins: [{ id: 'B', x: 0, y: 20 }, { id: 'A', x: 60, y: 20 }], shapes: [] });
  const key = add('c_key'), st = add('starter_motor');
  wire(bat, '+', st, '30'); wire(st, '31', g, 'G'); wire(bat, '+', key, '5'); wire(key, '4', st, '50');
  w = L.whyNotRunning(q, find(st), {});
  assert.ok(!w.found && !w.together && w.blind.length === 1 && w.blind[0].ref === key.label, 'a starter that is live on its battery pin is still waiting for its start signal');
  // two blind parts one after the other are both needed
  const mod = add('module'), pump = add('pump'), mp = pins(mod);
  wire(key, '4', mod, mp[0]); wire(mod, mp[3], pump, pins(pump)[0]); wire(pump, pins(pump)[1], g, 'G');
  w = L.whyNotRunning(q, find(pump), {});
  assert.ok(!w.found && w.together && w.blind.map((x) => x.ref).sort().join() === [key.label, mod.label].sort().join(), 'a module behind a key switch: both are named, together');
  // of several parts that would each do, the one named as a switch is the one to look at
  const radio = add('c_unit');
  wire(bat, '+', radio, 'B'); wire(radio, 'A', key, '4');
  w = L.whyNotRunning(q, find(st), {});
  assert.deepStrictEqual(w.blind.map((x) => x.ref), [key.label], 'the key switch, not the radio that happens to sit on the same wire');
  assert.strictEqual(L.blindParts(q, find(st)).length, 2, 'though either would do');

  // resistor values, ratings and positions as written
  [['R47', 0.47], ['k47', 470], ['4.7k', 4700], ['1.2.3', null], ['1k\u2126', 1000]].forEach(([t, o]) => assert.strictEqual(L.parseOhms(t), o, 'ohms: ' + t));
  const amps = (type, props) => +L.partCurrent(v, add(type, props)).toFixed(4);
  assert.strictEqual(amps('motor', { amps: '400mA' }), 0.4, 'milliamps');
  assert.strictEqual(amps('lamp', { watts: '1.2kW' }), 100, 'kilowatts');
  assert.strictEqual(amps('lamp', { watts: '2 × 60W' }), 10, 'two lamps');
  const pp = [{ id: '1', n: 'IGN' }, { id: '2' }, { id: '3', n: 'BAT' }, { id: 'IGN-1' }];
  const joins = (t) => JSON.stringify(L.parsePositions('Off:\nOn: ' + t, pp)[1].joins);
  assert.strictEqual(joins('3-1-2'), '[["3","1"],["1","2"]]', 'a run of pins joins them all');
  assert.strictEqual(joins('3 to 1; bat to 2'), '[["3","1"],["3","2"]]', 'semicolons and names');
  assert.strictEqual(joins('3-IGN-1-2'), '[["3","IGN-1"],["IGN-1","2"]]', 'the longest pin id wins');
  assert.strictEqual(joins('3-1-9'), '[["3","1"],["1","9"]]', 'a pin that is not there is kept as written');
}

// a mains load has no volts and amps worked out, but its supply path can still be shown
{
  const tp = L.templateList().find((x) => x.id === 'dol-starter'), q = L.newDoc('dol'), v = L.view(q, 0);
  L.applyProjectType(q, 'factory');
  const bl = L.templateBlock(tp.id, q); q.sheets[0].parts = bl.parts; q.sheets[0].wires = bl.wires;
  const inv = L.buildNet(q, { switches: 'open', relays: 'open', protect: false }).inv, m = inv.find((it) => it.p.type === 'motor3'), start = inv.find((it) => it.p.type === 'pb_start');
  const w = L.whyNotRunning(q, m, {});
  assert.ok(w.found && w.changes.length === 1 && w.changes[0].key === L.partKey(start.p) && w.changes[0].back === 0, 'the motor needs the start button, which springs back');
  const pressed = L.simulate(q, { [L.partKey(start.p)]: 1 }), held = L.simulate(q, {}, { relays: pressed.relays });
  assert.ok(pressed.loads.has(m.p.id) && held.loads.has(m.p.id), 'and the contactor holds itself in when the button is let go');
  assert.strictEqual(L.currentPath(L.solveCircuit(q, {}), v.sheet.id, m.p.id), null, 'no path while it is stopped');
  const path = L.currentPath(L.solveCircuit(q, {}, { relays: pressed.relays }), v.sheet.id, m.p.id);
  const contactor = inv.find((it) => it.p.type === 'contactor'), wiresTo = v.wires.filter((x) => x.to.part === m.p.id && ['U', 'V', 'W'].includes(x.to.pin) || x.from.part === m.p.id && ['U', 'V', 'W'].includes(x.from.pin));
  assert.ok(path && path.parts.has(m.p.id) && path.parts.has(contactor.p.id) && wiresTo.length === 3 && wiresTo.every((x) => path.wires.has(x.id)), 'its three phases are followed back through the contactor to the supply');
}

console.log(`ok: ${n} components, example project with ${s.sheets.length} sheets and ${L.wireList(s).length} wires`);
