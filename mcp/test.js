// Smoke test: start the server over stdio and build a small diagram.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loom-'));
  const t = new StdioClientTransport({ command: process.execPath, args: [path.join(__dirname, 'server.js')], env: { ...process.env, LOOMWRIGHT_DIR: dir, LOOMWRIGHT_LIBRARY: path.join(dir, 'library.json') } });
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(t);
  const tools = await c.listTools();
  console.log('tools:', tools.tools.map((x) => x.name).join(', '));
  const call = async (name, args) => { const r = await c.callTool({ name, arguments: args }); const txt = r.content.map((x) => x.text).join('\n'); if (r.isError) throw new Error(name + ': ' + txt); return txt; };
  console.log(await call('build_diagram', {
    path: 'test-horns.loom', title: 'Horn circuit', project: 'Test', standard: 'lr',
    parts: [{ ref: 'BAT1', type: 'battery' }, { ref: 'F1', type: 'fuse', props: { rating: '15A' } }, { ref: 'K1', type: 'relay4' }, { ref: 'S1', type: 'switch_push_no' }, { ref: 'B1', type: 'horn' }, { ref: 'E1', type: 'ground_chassis' }, { ref: 'E2', type: 'ground_chassis' }],
    wires: [
      { from: 'BAT1:+', to: 'F1:1', colour: 'brown', gauge: 2.5, length: 1, current: 8 },
      { from: 'F1:2', to: 'K1:30', colour: 'NR', gauge: 1.5, length: 0.5 },
      { from: 'K1:87', to: 'B1:1', colour: 'purple/black', gauge: '14 awg', length: 1.5, current: 8 },
      { from: 'B1:2', to: 'E1:G', colour: 'black', gauge: 1.5 },
      { from: 'F1:2', to: 'S1:1', colour: 'N', gauge: 0.5 },
      { from: 'S1:2', to: 'K1:86', colour: 'purple', gauge: 0.5 },
      { from: 'K1:85', to: 'E2:G', colour: 'B', gauge: 0.5 },
      { from: 'BAT1:-', to: 'E1:G', colour: 'black', gauge: 16 },
    ],
  }));
  console.log(await call('add_custom_colour', { path: 'test-horns', name: 'Bronze green', code: 'BG', hex: '#4b5a3c' }));
  console.log(await call('update_wire', { path: 'test-horns', wire: 'W3', colour: 'bronze green', tracer: 'white' }));
  console.log(await call('define_component', { path: 'test-horns', name: 'Horn controller', left: [{ id: '1', name: '+12V' }, { id: '2', name: 'GND' }], right: [{ id: '3', name: 'OUT' }] }));
  console.log(await call('add_part', { path: 'test-horns', type: 'c_horn_controller', ref: 'U1' }));
  console.log((await call('get_diagram', { path: 'test-horns' })).split('\n').slice(0, 14).join('\n'));
  console.log(await call('check_diagram', { path: 'test-horns' }));
  // a second sheet, harnesses and colour reuse
  console.log(await call('build_diagram', {
    path: 'test-horns', sheet: 'Rear lights',
    parts: [{ ref: 'F5', type: 'fuse', props: { rating: '10A' } }, { ref: 'H1', type: 'lamp' }, { ref: 'E5', type: 'ground_chassis' }],
    wires: [{ from: 'F5:2', to: 'H1:1', colour: 'purple', gauge: 1, harness: 'Rear body', circuit: 'Work lamp' }, { from: 'H1:2', to: 'E5:G', colour: 'black', gauge: 1, harness: 'Rear body' }],
  }));
  console.log(await call('update_wire', { path: 'test-horns', wire: 'W6', harness: 'Engine bay', circuit: 'Horn switch' }));
  const usage = await call('colour_usage', { path: 'test-horns' });
  console.log(usage);
  if (!/Work lamp in Rear body/.test(usage)) throw new Error('colour usage misses the reuse');
  console.log(await call('set_colour_stock', { path: 'test-horns', colours: ['red', 'black', 'brown', 'purple'], only: true }));
  // picture-to-component: a drawn symbol saved to the user library
  console.log(await call('define_component', {
    name: 'Switch panel 3-way', prefix: 'SP', width: 120, height: 80,
    shapes: [{ t: 'rect', x: 10, y: 0, width: 100, h: 80, rx: 4 }, { t: 'text', x: 60, y: 44, text: 'SWITCH PANEL', size: 8, weight: 600 }, { t: 'line', x1: 0, y1: 20, x2: 10, y2: 20 }, { t: 'line', x1: 110, y1: 20, x2: 120, y2: 20 }, { t: 'line', x1: 110, y1: 40, x2: 120, y2: 40 }, { t: 'line', x1: 110, y1: 60, x2: 120, y2: 60 }],
    pins: [{ id: 'B+', x: 0, y: 20, name: 'Feed' }, { id: '1', x: 120, y: 20 }, { id: '2', x: 120, y: 40 }, { id: '3', x: 120, y: 60 }],
  }));
  // a custom switch with positions works in the live test
  console.log(await call('define_component', { path: 'test-horns', name: 'Key switch', prefix: 'S', left: [{ id: '5', name: 'Feed' }], right: [{ id: '1', name: 'Run' }, { id: '4', name: 'Start' }],
    positions: [{ name: 'Off', joins: [] }, { name: 'Run', joins: [['5', '1']] }, { name: 'Start', joins: [['5', '1'], ['5', '4']], spring: true }] }));
  try { await call('define_component', { name: 'Bad key', left: [{ id: '5' }], right: [{ id: '1' }], positions: [{ name: 'Off', joins: [] }, { name: 'On', joins: [['5', '9']] }] }); throw new Error('bad position pin accepted'); } catch (e) { if (!/not a pin/.test(e.message)) throw e; }
  console.log(await call('add_part', { path: 'test-horns', type: 'c_key_switch', ref: 'S9' }));
  if (!/S9: \[Off\] \| Run \| Start/.test(await call('test_circuit', { path: 'test-horns' }))) throw new Error('custom switch positions not listed');
  const lib = JSON.parse(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'));
  if (!lib.parts.some((x) => x.id === 'c_switch_panel_3_way')) throw new Error('component not saved to library');
  if (!/c_switch_panel_3_way/.test(await call('list_components', { search: 'switch panel' }))) throw new Error('library component not listed');
  console.log(await call('add_part', { path: 'test-horns', sheet: 2, type: 'c_switch_panel_3_way', ref: 'SP1' }));
  console.log(await call('add_wire', { path: 'test-horns', sheet: 'Rear lights', from: 'SP1:1', to: 'F5:1', colour: 'red', gauge: 1, harness: 'Rear body' }));
  console.log(await call('check_diagram', { path: 'test-horns' }));
  const g = await call('get_diagram', { path: 'test-horns' });
  if (!/Sheet 2: Rear lights/.test(g) || !/SP1/.test(g)) throw new Error('sheet 2 missing');
  console.log(await call('add_sheet', { path: 'test-horns', action: 'add', name: 'Copy', sheet: 1, copy: true }));
  console.log(await call('export_svg', { path: 'test-horns' }));
  fs.copyFileSync(path.join(dir, 'test-horns-1.svg'), path.join(os.tmpdir(), 'mcp-test.svg'));
  fs.copyFileSync(path.join(dir, 'test-horns-2.svg'), path.join(os.tmpdir(), 'mcp-test-2.svg'));
  // 0.3 tools: build details, revisions, trace, live test, load budget, lists, formboard, import/export
  const expect = (txt, re, what) => { if (!re.test(txt)) throw new Error(`${what}: ${txt.slice(0, 400)}`); return txt; };
  console.log(await call('list_connector_series', {}).then((x) => expect(x, /Deutsch DT/, 'series').split('\n').slice(0, 4).join('\n')));
  console.log(await call('issue_revision', { path: 'test-horns', description: 'First issue', by: 'test' }));
  console.log(await call('update_part', { path: 'test-horns', ref: 'K1', mpn: 'V23134', supplier: 'Test supplier', cost: 4.5, location: 'Under dash' }));
  console.log(await call('update_wire', { path: 'test-horns', wire: 'W3', insulation: 'flry_b', end_a: { term: 'ring_m6_red', method: 'crimp', strip: 6, shrink: '3:1 adhesive' } }));
  console.log(await call('define_cable', { path: 'test-horns', name: 'C1', type: 'multicore', cores: 4, wires: ['W5', 'W6'] }));
  console.log(await call('update_part', { path: 'test-horns', ref: 'F1', props: { rating: '25A' } }));
  expect(await call('list_revisions', { path: 'test-horns' }), /changes? since A not yet issued/, 'unissued changes');
  const cmp = expect(await call('compare_revisions', { path: 'test-horns' }), /F1: rating 15A → 25A/, 'compare');
  console.log(cmp);
  expect(await call('issue_revision', { path: 'test-horns', description: 'Bigger horn fuse' }), /revision B/, 'second revision');
  expect(await call('compare_revisions', { path: 'test-horns', from: 'A', to: 'B' }), /rating 15A → 25A/, 'A to B');
  expect(await call('report', { path: 'test-horns', kind: 'cut' }), /Ring M6/, 'cut list shows the terminal');
  expect(await call('report', { path: 'test-horns', kind: 'bom' }), /V23134/, 'BOM shows the part number');
  console.log(await call('project_settings', { path: 'test-horns', clouds: 'A', page: 'A3', drawnBy: 'Test', currency: '£' }).then((x) => x.split('\n')[0]));
  try { await call('restore_revision', { path: 'test-horns', rev: 'A' }); throw new Error('restore should refuse with unissued changes'); } catch (e) { if (!/would be lost/.test(e.message)) throw e; }
  expect(await call('restore_revision', { path: 'test-horns', rev: 'A', confirm: true }), /back to revision A/, 'restore');
  expect(await call('get_diagram', { path: 'test-horns', sheet: 1 }), /rating=15A/, 'restored fuse rating');
  const tr = expect(await call('trace_circuit', { path: 'test-horns', from: 'K1:87' }), /W3/, 'trace');
  console.log(tr);
  const sw = expect(await call('test_circuit', { path: 'test-horns' }), /S1:/, 'switchable parts');
  console.log(sw);
  const on = expect(await call('test_circuit', { path: 'test-horns', set: { S1: 1 } }), /Running: .*B1/, 'horn runs with the button pressed');
  console.log(on);
  expect(await call('test_circuit', { path: 'test-horns', set: { S1: 1, F1: 'Blown' } }), /Running: nothing/, 'blown fuse stops the horn');
  expect(await call('test_circuit', { path: 'test-horns', explain: ['B1'] }), /B1: not running\. It would run with S1=/, 'explains what would run the horn');
  expect(await call('test_circuit', { path: 'test-horns', set: { S1: 1 }, after_seconds: 5, explain: ['B1'] }), /After 5 s[\s\S]*B1: running\./, 'time passes and a running load is reported as running');
  const lb = expect(await call('load_budget', { path: 'test-horns' }), /F1 .*of 15 A/, 'load budget');
  console.log(lb);
  if ((lb.match(/F1 \(/g) || []).length !== 1) throw new Error('a fuse drawn on two sheets is listed twice');
  for (const kind of ['wires', 'bom', 'cable', 'usage', 'fuses', 'connectors', 'cut', 'labels', 'locations', 'nets']) expect(await call('report', { path: 'test-horns', kind }), /^"/, 'report ' + kind);
  console.log(await call('report', { path: 'test-horns', kind: 'cut', out: 'cut.csv' }));
  const fb = expect(await call('harness_formboard', { path: 'test-horns', harness: 'Rear body' }), /Branches:/, 'formboard');
  console.log(fb);
  const b1 = /\n {2}(\S+): /.exec(fb.split('Branches:')[1])[1];
  console.log(expect(await call('harness_formboard', { path: 'test-horns', harness: 'Rear body', lengths: { [b1]: 800 }, sleeve: { [b1]: 'braid' }, apply_lengths: true }), /Copied routed lengths/, 'apply lengths').split('\n').slice(-1)[0]);
  expect(await call('get_diagram', { path: 'test-horns', sheet: 2 }), /W9: .* 1\.4m/, 'routed length copied with allowance');
  for (const format of ['dxf', 'wireviz', 'html', 'pack']) console.log(await call('export', { path: 'test-horns', format }));
  console.log(await call('export', { path: 'test-horns', format: 'formboard_dxf', harness: 'Rear body' }));
  if (!fs.readFileSync(path.join(dir, 'test-horns-build-pack.html'), 'utf8').includes('Revision history')) throw new Error('pack misses revisions');
  fs.writeFileSync(path.join(dir, 'list.csv'), 'Wire,From,To,Colour,Size,Length\nW1,BAT9:+,F9:1,red,6,0.3\nW2,F9:2,H9:1,NR,1.0,2\n');
  console.log(await call('import', { path: 'test-horns', format: 'csv', file: 'list.csv', sheet: 'Imported' }));
  console.log(await call('import', { path: 'test-horns', format: 'wireviz', file: 'test-horns.yml', sheet: 'From WireViz' }));
  console.log(await call('import', { path: 'test-horns', format: 'lengths', text: 'Wire,Length\nW1,1200\n' }));
  expect(await call('get_diagram', { path: 'test-horns' }), /Imported/, 'imported sheet');
  // 0.4 tools: volts and amps, fault finding, colours, stock, build, starter circuits, PDF, household and factory
  console.log(expect(await call('solve_circuit', { path: 'test-horns', set: { S1: 1 } }), /K1: [\d.]+ V/, 'volts at the relay coil'));
  console.log(expect(await call('fault_find', { path: 'test-horns', part: 'B1', symptom: 'dead', out: 'horn-fault.html' }), /FAULT FINDING/, 'fault sheet').split('\n').slice(0, 6).join('\n'));
  console.log(expect(await call('suggest_colours', { path: 'test-horns', from: 'F1:2', to: 'B1:1', gauge: 1.5 }), /^1\. /, 'colour suggestions'));
  fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, 'library.json'), 'utf8')), blocks: [{ id: 'blk1', name: 'Kept', parts: [], wires: [] }] }));
  console.log(await call('stock', { cable: [{ gauge: 1.5, colour: 'brown/red', metres: 20 }], items: [{ name: 'Relay', qty: 2 }] }));
  if (!JSON.parse(fs.readFileSync(path.join(dir, 'library.json'), 'utf8')).blocks) throw new Error('saving the library dropped the blocks');
  console.log(expect(await call('shopping_list', { path: 'test-horns' }), /Cable \(need/, 'shopping list').split('\n').slice(0, 4).join('\n'));
  console.log(expect(await call('build_progress', { path: 'test-horns', set: [{ wire: 'W1', cut: true, ends: true }, { wire: 'W2', test: 'fail', note: 'open circuit' }] }), /FAILED/, 'build progress'));
  expect(await call('add_starter_circuit', { path: 'test-horns' }), /cu-rcbo/, 'starter list');
  console.log(await call('add_starter_circuit', { path: 'test-horns', sheet: 'Spots', template: 'spots' }));
  console.log(await call('tidy_wires', { path: 'test-horns', sheet: 'Spots' }));
  console.log(await call('export', { path: 'test-horns', format: 'pdf', tables: ['wires', 'bom'] }));
  if (fs.readFileSync(path.join(dir, 'test-horns.pdf')).subarray(0, 5).toString() !== '%PDF-') throw new Error('no PDF');
  // household
  console.log(await call('create_diagram', { path: 'house', title: 'House' }));
  console.log((await call('project_settings', { path: 'house', projectType: 'household', mains: { building: 'dwelling', country: 'wales' } })).split('\n').slice(0, 3).join('\n'));
  console.log(await call('add_starter_circuit', { path: 'house', template: 'cu-rcbo' }));
  console.log(await call('update_wire', { path: 'house', wire: 'W11', method: '103', insul: '100' }));
  const hc = expect(await call('check_diagram', { path: 'house', includeInfo: true }), /qualified electrician/, 'mains disclaimer with the checks');
  console.log(hc);
  expect(await call('report', { path: 'house', kind: 'circuits' }), /ring/, 'circuit schedule');
  // time: a pulse timer relay drops out after its delay; a resistor in a lamp's return still lets it run
  await call('create_diagram', { path: 'timer', title: 'Timer' });
  for (const [type, ref, props] of [['battery', 'BAT1'], ['switch_spst', 'S1'], ['timer_relay', 'K1', { delay: '10s' }], ['lamp', 'H1'], ['resistor', 'R1', { value: '10R' }], ['ground_chassis', 'E1']]) await call('add_part', { path: 'timer', type, ref, ...(props ? { props } : {}) });
  for (const [from, to] of [['BAT1:+', 'S1:1'], ['S1:2', 'K1:86'], ['K1:85', 'E1:G'], ['BAT1:+', 'K1:30'], ['K1:87', 'H1:1'], ['H1:2', 'R1:1'], ['R1:2', 'E1:G'], ['BAT1:-', 'E1:G']]) await call('add_wire', { path: 'timer', from, to, colour: 'red', gauge: 1 });
  expect(await call('test_circuit', { path: 'timer', set: { S1: 'Closed' }, after_seconds: 4 }), /Timers still running: K1 6 s left[\s\S]*Running: H1/, 'timer still running after 4 s, lamp on through its resistor');
  expect(await call('test_circuit', { path: 'timer', set: { S1: 'Closed' }, after_seconds: 12, explain: ['H1'] }), /Running: nothing[\s\S]*H1: not running although its switches are set/, 'timer has dropped out after 12 s');
  // a push button is named as a position that springs back; a lamp behind a control module is put down to the module
  for (const [type, ref] of [['switch_push_no', 'S2'], ['lamp', 'H2'], ['module', 'A1'], ['lamp', 'H3']]) await call('add_part', { path: 'timer', type, ref });
  for (const [from, to] of [['BAT1:+', 'S2:1'], ['S2:2', 'H2:1'], ['H2:2', 'E1:G'], ['BAT1:+', 'A1:L1'], ['A1:R1', 'H3:1'], ['H3:2', 'E1:G']]) await call('add_wire', { path: 'timer', from, to, colour: 'red', gauge: 1 });
  expect(await call('test_circuit', { path: 'timer', explain: ['H2', 'H3'] }), /H2: not running\. It would run with S2=Closed \(a position that springs back when let go\)[\s\S]*H3: not running, and no switch setting runs it\. It would run if A1 passed power\. A control module is not simulated/, 'sprung positions and blind modules are explained');
  // factory
  console.log(await call('create_diagram', { path: 'panel', title: 'Panel' }));
  await call('project_settings', { path: 'panel', projectType: 'factory' });
  console.log(await call('add_starter_circuit', { path: 'panel', template: 'dol-starter' }));
  expect(await call('test_circuit', { path: 'panel', set: { S3: 'Pressed' } }), /Relays pulled in: K1/, 'start button pulls in the contactor');
  expect(await call('test_circuit', { path: 'panel', set: { S3: 'Pressed' }, then: [{ S3: 'Released' }] }), /Relays pulled in: K1/, 'hold-in contact keeps the contactor in');
  expect(await call('test_circuit', { path: 'panel', set: { S3: 'Pressed' }, then: [{ S3: 'Released' }, { S2: 'Pressed' }] }), /Relays pulled in: none/, 'stop drops the contactor out');
  console.log(await call('number_wires_by_potential', { path: 'panel' }));
  expect(await call('report', { path: 'panel', kind: 'motors' }), /M1/, 'motor list');
  // compressed air
  expect(await call('compressed_air_report', { path: 'panel' }).then(() => '', (e) => e.message), /no compressed air systems/, 'no air systems yet');
  expect(await call('list_compressed_air_parts', {}), /impact-12/, 'air parts');
  console.log((await call('set_compressed_air_system', { path: 'panel', example: 'workshop' })).split('\n').slice(0, 4).join('\n'));
  const air = expect(await call('set_compressed_air_system', { path: 'panel', system: { name: 'Shed', settings: { use: 'home' }, compressors: [{ kind: 'piston', fad: 200 }], receivers: [{ litres: 50 }], pipes: [{ id: 'p1', name: 'Main', material: 'pvc', size: '20', length: 8 }], drops: [{ pipe: 'p1', name: 'Bench', tools: [{ kind: 'impact-12' }] }] } }), /D1-PVC/, 'PVC pipe is an error');
  expect(air, /Planning estimates only/, 'air disclaimer');
  expect(await call('compressed_air_report', { path: 'panel', system: 'Workshop air' }), /D3-PSSR/, 'PSSR note for a receiver at work');
  await c.close();
  console.log('MCP smoke test passed');
})().catch((e) => { console.error(e); process.exit(1); });
