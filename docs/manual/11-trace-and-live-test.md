# Circuit trace and live test

Two tools help you follow a circuit through a drawing: the **trace**, which lights up everything connected to one wire, and the **live test**, which lets you operate switches and fuses to see what would run, and works out the volts and amps a meter should read.

## Tracing a circuit

A trace highlights one circuit: every wire joined to the one you pick, on every sheet.

To start a trace, do any of these:

- hold <kbd>Alt</kbd> and click a wire or a pin,
- select a wire and press <kbd>T</kbd>, or click **Trace** on the tool rail,
- click **Trace circuit** in a wire's Properties,
- click the **⤳** beside a pin in a part's Properties,
- click a row in the **Circuits** list.

While a trace is on:

- the traced wires are highlighted, and the sheet tabs mark the other sheets the circuit reaches,
- the Properties pane shows the circuit's name, how many wires and connections it has and on how many sheets, and lists its wires sheet by sheet. Click a wire in the list to go to it,
- the status bar says **Tracing a circuit across all sheets. Esc to clear.**

Press <kbd>Esc</kbd> to clear the trace.

### What counts as one circuit

A circuit, for the trace, is everything joined by wire with nothing in between that can break it. The trace follows wires through:

- splices, busbars, terminal strips and bulkhead grommets,
- mated connector pairs, cavity to cavity,
- off-sheet references and net labels with the same name, to other sheets,
- the same part drawn on several sheets.

It stops at anything that can switch or break the circuit, or that uses the power: switches, fuses, relays and loads. So tracing the feed to a lamp shows the wires from the switch to the lamp, not the battery side of the fuse. Trace the other side separately.

All earth points belong to one circuit, called **EARTH**.

### The circuit's name

LoomWright names a traced circuit from, in order of preference: the name of a net label or off-sheet link on it; the circuit names you gave its wires; a supply it starts from (such as `BAT1 +`). Otherwise it is numbered.

## The Circuits list

The **Circuits** tab in the Lists pane lists every circuit in the project: its name, how many wires and connections it has, which sheets it is on, and the pins it goes to. Click a row to trace it.

This list is a good way to check a drawing: a circuit you expected to be one piece that shows up as two usually means a missing wire or a mistyped link name.

## The live test

The live test treats every battery as live and lets you operate the switches and fuses, to see which wires would carry power and which loads would run.

Start it with **Tools › Live circuit test**, or the **Test** button on the tool rail. The sheet gets a green border, the status bar shows **LIVE TEST**, and you cannot edit the drawing until you stop.

![The live test on the example project](../../app/manual/img/live-test.png "The live test: switch S1 is on, so relay K1 has pulled in and the light bar H1 is lit. Powered wires glow, and each running load shows its volts and amps.")

### Operating parts

Click a part on the sheet to move it to its next position, or choose its position under **Controls** in the Properties pane. On a project with many switches and fuses, **Controls** shows those of the sheet you are on, and the rest under **Other sheets**: click that to open the list.

**Positions that spring back.** A push button stays pressed only while you hold the mouse button down on it, and springs back when you let go, as the real one does. So does the **Start** position of the ignition switch, a start or stop button, and any position of your own switch marked `(spring)`. Where a switch has several resting positions as well, such as a key switch, a click moves between those, and holding the mouse button down on it goes to the sprung position until you let go. Chosen from **Controls**, a sprung position stays in for a moment and then goes back. To keep one in while you look at the circuit, tick **Hold push buttons and sprung positions in** under **Controls**.

**Fuse boxes.** Click a fuse in a fuse box to blow that one fuse; click it again to mend it. **Controls** lists the box with **All fuses OK** and each fuse blown in turn. One fuse of a box can be blown at a time.

The parts you can operate, and their positions, are:

| Part | Positions |
| --- | --- |
| Blade fuse, Maxi / MIDI / ANL fuse, fusible link, circuit breaker | OK, Blown |
| Fuse box, Lucas four-fuse box | All fuses OK, then each fuse blown |
| Switch, push button (normally open), pressure and temperature switches | Open, Closed |
| Push button (normally closed) | Closed, Pressed (open) |
| Changeover switch | Position 1, Position 2 |
| Double-pole changeover | Position A, Position B |
| Illuminated rocker switch | Off, On |
| Rocker switch, 8 pin (Contura style) | Down, Off, Up |
| Rotary switch | Off, then each position |
| Ignition switch | 0 Off, I Accessory, II Ignition, III Start |
| Battery isolator | Off, On (starts On) |
| Door / pin switch | Door shut, Door open |
| Split charge relay (VSR) | Open, Combined |
| Flasher unit | Off, Flashing (on) (starts on) |
| Winch control box | Stop, Wind in, Wind out |
| A custom component with switch positions | The positions given in the component builder |
| A control module with **Switch positions** filled in | The positions given there |
| Alternator | Engine off, Engine running |
| Solar panel | Dark, Sun |
| Push button, start (NO), Push button, stop (NC), Emergency stop | Released, Pressed |
| Isolator, three-pole; Circuit breaker, three-pole; Motor circuit breaker (MPCB) | On, Off |
| MCB, RCBO, RCD, main switch, fused connection unit | On, Off or tripped |
| Overload relay (thermal) | Not tripped, Tripped |

**Relays are not operated by hand.** A relay pulls in by itself when its coil has a feed on one side and an earth on the other, as a real one would. To test a relay circuit, operate the switch that feeds its coil. A **Contactor** works the same way.

A **Contact of a contactor or relay** drawn apart from its coil follows the contactor or relay with the same reference. It is not in **Controls**, and clicking it only tells you which coil it follows. Under it on the sheet, it shows **Coil on** or **Coil off**.

The live test remembers which relays and contactors were pulled in a moment ago. So a hold-in contact across a start button keeps the contactor in when you set the button back to **Released**, as a real latching circuit does. Press the stop button to drop it out. Stopping the live test and starting it again starts with every relay out.

**Resistors pass current.** A lamp or LED with a resistor in its feed or its earth runs, and the volts and amps allow for the resistor. Write the value as `470R`, `4k7`, `1M`, `R47` or `470 ohm`; a resistor with no value LoomWright can read is taken as 1 kΩ, and says so under its **Value** field. With the engine off, the alternator's **D+ / IND** terminal sinks current to earth, so a charge warning lamp wired from the ignition feed to D+ lights with the ignition on and goes out when you set the alternator to **Engine running**.

**Time runs in the live test.** A **Flasher unit** set to **Flashing** switches its output on and off, so the lamps it feeds flash. The figures in the Properties pane are for the on beat. A flasher with nothing switched on through it does nothing.

A **Timer / delay relay** follows its **Delay** (such as `30s`, `2 min` or `500ms`) in the way its **Type** says:

| Type | What the relay does |
| --- | --- |
| On for the delay, then off | Pulls in when its trigger is powered and drops out once the delay has passed, as a glow plug timer or a heated screen timer does. Switch the trigger off and on again to start it again. |
| On after the delay | Pulls in once its trigger has been powered for the delay. |
| Stays on for the delay after the trigger goes off | Pulls in with its trigger, and stays in for the delay after the trigger has gone, as a courtesy light delay does. |

While a timer is running, **Working now** shows the time it has left. **Reset all** also resets the timers.

### What you see

- **Powered wires glow**, and loads that have both a live feed and an earth are highlighted as working.
- **Working now**, in the Properties pane, counts the loads on, the relays pulled in and the live wires, and names the parts that are working.
- If a position connects a supply straight to earth, a **Short circuit** warning names the supply.
- Switches show their position under them on the sheet.
- Each running load with a current or wattage shows its volts and amps beside it, such as `12.3 V · 4.5 A`. See [Volts and amps](#volts-and-amps).
- A fuse carrying more than 80% of its rating shows its current and rating beside it, such as `F3: 12.4 A / 10 A`: amber above 80%, red when it is over its rating and would blow.

### What would make it run

**Click a load that is not running** and LoomWright works out the fewest changes that would run it, from the positions the parts are in now: which switches to move, which blown fuses to mend. They are listed at the top of the Properties pane. **Make these changes** sets them, and lights up the load's current path. A push button or other position that springs back is marked *(springs back)*: it is pressed for a moment and let go, as you would press it, so a circuit that holds itself in (a motor starter, say) stays running and one that does not stops again. Tick **Hold push buttons and sprung positions in** first to keep it pressed.

LoomWright tries up to three changes at once. If none of them runs the load, it says so: check that the load has a feed and an earth, or use **Fault finding** for a step-by-step test. If the project has no battery, power supply or other source at all, the live test says that at the top of the pane. A load held off by a timer relay that has run out is named as that.

Sometimes nothing can run a load because its feed, or the coil of a relay that switches it, goes through a part LoomWright cannot see inside. It then names that part: a **custom component with no switch positions** (a key switch drawn as a custom part, say), or a **control module**. Where several such parts would each do, it names the likeliest: a custom component before a module, and a part named as a switch before one that is not. Where two or more are in the way one after the other, such as a column stalk fed from a key switch, it names them all and says that all of them are needed. Click a name to go to it. For a custom switch, give it its positions in the component builder, from its documentation, and the circuits behind it come to life. See [Component builder](09-component-builder.md).

A **Control module / ECU** that is really a switch, such as a hazard switch or a column stalk drawn as a box of named pins, can be made to work without redrawing it. Select it and fill in **Switch positions** in the Properties pane, one position per line, in the same way as in the component builder: `Left: IN-OUT L`. Pins can be written by name or by id (`L1`, `R2`).

### Current flow and current paths

- Tick **Show current flow** under **Current** in the Properties pane to see moving dashes along every wire carrying current, in the direction the current flows: out of the supply, through the load and back to earth. The more amps, the faster they move. LoomWright remembers the choice. If your computer is set to reduce motion, the dashes stand still.
- **Click a running load or a pulled-in relay** on the sheet, or its name under **Working now** or in **Voltage at each load**, to light up the path its current takes: the feed from the supply through fuses, switches and relay contacts, and the earth back to the supply. When a relay is on that path, the circuit that powers its coil lights up too, so you can see everything that makes the load run. For a relay, the path is that of its coil. Everything else is dimmed, and the path stays lit while a flasher flashes. Click the load again, or **Clear path**, to go back.
- A load with no current or wattage set is given a small nominal current for the flow and the path, so its wires still show. Its volts and amps are still listed as **no rating**.
- **Mains parts** (a three-phase motor, a light, a socket, a cooker) can be clicked in the same way. Volts and amps are worked out for battery and other DC circuits only, so a mains part shows the way its supply reaches it, through the isolators, breakers and contactors on the way, with the control circuit of any contactor. Clicked while it is off, it is told what would make it run, such as pressing the start button.

**Reset all** puts every part back to its starting position. **Stop test**, or <kbd>Esc</kbd>, ends the test.

### Volts and amps

While the test runs, LoomWright works out the voltage and current through the circuit, from the wire sizes and lengths and the load ratings. The figures are a guide to what a meter should read on a healthy circuit, not a measurement.

The badge beside each running load is green when the load loses 3% of its supply voltage or less, amber up to 10%, and red above 10%.

Under **Working now** the Properties pane adds:

- **Voltage at each load**: each running load and relay coil, with its volts, amps and the drop from the supply that feeds it. A load with no current or wattage says **no rating**. Click a load to go to it.
- **Fuses carrying current**: each fuse, or power module output, with its current, its rating and the current as a percentage of the rating. Over the rating is red, and over 80% is amber.
- **Supplies**: each battery, alternator, charger or power supply, with its volts, its current and what it is doing: supplying, charging, resting, running, off, at its current limit or not supplying.
- **Battery at rest, V**: the voltage of the battery with nothing running. Leave it blank for a charged battery: 12.6 V on a 12 V system, scaled for other system voltages.
- Notes, for example that a fuse would blow, that a load loses more than 10% of its supply voltage, or that some wires have no length, so their drop is not counted. If there is a short circuit, the figures show the fault current.

How LoomWright works the figures out:

- A battery is taken as 12.6 V at rest, scaled for the system voltage or for the battery's own **Volts**.
- A running alternator gives 14.2 V on a 12 V system, up to its rated amps.
- A solar panel in **Sun** gives up to its rated watts.
- A DC-DC charger switches on when its input, and its ignition sense if wired, is above 60% of the system voltage. It then gives 14.4 V on a 12 V system, up to its rated amps.
- Wires are copper at 20 °C, from their size and length. A wire with no length counts as no resistance.
- Fuses, switches, relay contacts, connector pairs and power module outputs each add a small contact resistance, as clean parts would.
- A load draws its rated current, or its wattage at the system voltage. An LED is treated as a diode. A relay coil draws about 0.15 A.

Set the **System voltage** in the drawing settings to match your supply. See [Sheet and drawing settings](05-projects-and-sheets.md#sheet-and-drawing-settings).

To find out why a load does not work as it should, click **Fault finding…** at the bottom of the pane. See [Fault finding](12-fault-finding.md).

> The live test works from the drawing. It does not model timing, heat or worn parts, so it cannot tell you that a relay is too slow or a joint is corroded. Its volts and amps are worked out, not measured. A real meter reading always wins.

### Mains and factory parts in the live test

The live test treats a 24 V power supply and a control transformer as supplies, at their set voltage, so a 24 V or control transformer control circuit can be tested. Contactor coils, push buttons, emergency stops and overload trip contacts work as described above. Indicator lamps light when they have a feed and a return.

In a factory or mixed project, net labels named `L1`, `L2` and `L3` are treated as live. A three-phase motor runs when all three of its terminals U, V and W are live, so it runs when its isolator, motor circuit breaker and contactor are all closed. A drive passes power to its motor while its run input DI is live. A safety relay closes its outputs 13–14 and 23–24 while its coil is powered and both input channels, S11–S12 and S21–S22, are closed. PLC cards do not run.

In a household project the **Supply** is live. Because a household drawing is single-line, one line standing for the whole cable, a light, smoke alarm or appliance runs when the cable to it is live. There is no neutral to complete the circuit, so the live test shows what runs but not its volts and amps.

## Using them together

A good way to check a new circuit:

1. Trace each wire you have added, to make sure it joins what you meant and nothing else.
2. Run the live test, operate the switch for the circuit, and check the right load comes on and nothing else does.
3. Look at the volts at the load and the current through its fuse.
4. Blow its fuse, and check the load goes off.
5. Open the **Checks** list and deal with anything new.
