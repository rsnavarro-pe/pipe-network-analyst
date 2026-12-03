# Pipe network solver prototype

Run steady-state liquid networks locally from JSON. Single-fluid water networks use the Open Water Analytics EPANET 2.2 Toolkit, compiled to WebAssembly by `epanet-js` 0.9.0. Models with assigned fluid zones or fixed-rate pumps use the app's pressure and mass-balance solver. Both use Darcy–Weisbach pipe friction and constant minor-loss coefficients.

## Run locally

Use Node.js 22 or newer and npm. In PowerShell, these commands work from any directory. If you move the project, update the path in the first line.

```powershell
$solverDir = 'C:\Users\ronni\Documents\Codex\2026-12-01\i-x20\outputs\pipe-network-solver'
npm.cmd --prefix $solverDir ci
npm.cmd --prefix $solverDir test
npm.cmd --prefix $solverDir run solve -- models/six-pipe-loop.json
npm.cmd --prefix $solverDir run validate -- --json
```

On macOS or Linux, open a terminal in the project directory and use `npm ci`, `npm test`, and `npm run solve -- models/six-pipe-loop.json`. If npm reports a certificate-chain error on Windows and the required root certificate is installed in Windows, set `$env:NODE_USE_SYSTEM_CA = '1'` before installing. The solve command prints JSON and returns a nonzero exit code for invalid input or failed convergence. The validation command compares every benchmark output against its target and returns a nonzero exit code on a failed comparison.

### Browser smoke tests

Install Playwright's Chromium binary once, then run the browser smoke suite:

```bash
npx playwright install chromium
npm run test:browser
```

The browser runner starts and stops its own local editor server on `127.0.0.1` using port `4179` by default (override with `PIPE_EDITOR_TEST_PORT`), independent of the regular editor on port `4173`. Keep `npm test` for the Node unit tests and hydraulic benchmarks.

## Open the web editor

With `$solverDir` set as above and dependencies installed, run this in PowerShell:

```powershell
npm.cmd --prefix $solverDir run editor
```

Keep that terminal open and visit [the local editor](http://127.0.0.1:4173/). The six-pipe example loads and solves on opening.

1. Choose **File → New model** and enter a name.
2. Open **Nodes** and choose a reservoir, top-up tank, or junction, then click the schematic to place it. With focus on the schematic, Enter places a node in an available spot. Enter its head or demand and elevation in **Properties**.
3. Choose **Connect pipe** and select the start and end nodes. Enter the pipe's actual length and diameter, roughness, and any minor-loss coefficient. The distance between nodes on the schematic is for layout only.
4. Choose **Run solver**, then open **Results** in the dock to see signed flows, pressures, and diagnostics. Use the result-set picker to switch between nodes, pipes, and installed equipment. After a hydraulic edit, the dock keeps the last successful solve visible under **Out of date**. Choose **Run solver** in that notice to refresh the values in place. A successful solve clears the warning. Switch between US customary and metric units using the header control.
5. Choose **File → Save model** to download a JSON project file, then use **File → Open model** to reopen it. The file stores hydraulic inputs, schematic positions, name, and display units. Open a saved project and run the solver to regenerate results. Existing version 1 solver JSON files also open in the editor with an automatically arranged schematic.

The desktop editor fills the viewport. On narrower screens, use **Schematic**, **Properties**, and **Results** above the workspace to switch views. The **Pump**, **Control / Loss**, and **Layout** menus group equipment and editing tools.

In **Results**, search **Nodes** by ID or type and **Pipes** by ID or endpoint. Search also matches fluid-zone names in zoned models. Click a column heading to sort, and click it again to reverse the order. Hover highlights an element in both the active table and the schematic. Select a row or schematic element to sync the selection. The **Results** tab opens the selected element's table and brings its row into view if it matches the search. The KPI strip identifies the junction with the lowest pressure. While results are **Out of date**, the last solved numbers are dimmed.

Use the checkboxes in **Pipes** or **Nodes** to select multiple pipes or junctions and highlight them on the schematic. Sorting and filtering preserve the selection. Choose **Edit selected** to open their bulk inputs in **Properties**.

Click the **Lowest junction pressure** card to select that junction on the schematic and jump to its row in **Nodes**. The card clears a search that excludes the junction and exits **Show Selected Only** so the row is visible.

The **Reservoir outflow** card shows total reservoir supply and jumps to the reservoir with the largest positive outflow.

Choose **Back to Summary** beside any Results table heading to return to the KPI cards while keeping the selection and table filters.

Use **Jump to Selected Row** near the KPI cards to open the selected element's Results table and focus its row. The button removes filters that hide the selected row.

Double-click a Results row, press **Enter** while its ID has keyboard focus, or choose **Inspect Selected** to open the element's inputs and calculated results in **Properties**.

With a row ID focused, press **Up** or **Down** to move through the visible rows in their current sort order, or **Home** or **End** to jump to the first or last visible row. Press **Space** to toggle the row's checkbox or **Enter** to inspect the row.

Use **Shift+Up** or **Shift+Down** to select a range of visible rows with checkboxes. **Shift+Home** and **Shift+End** extend the range to the first or last visible row with an enabled checkbox. Reversing direction shrinks the range while keeping earlier selections.

**Back to Results** returns to the previous table with its filters and sort order. It focuses the selected row when the row is visible in that table.

Choose **Keyboard Shortcuts** in Results to see the row navigation, selection, and inspection commands together.

Right-click a schematic element or a Results row to inspect it, switch between its schematic and table views, or change its checked selection when available. Press **Shift+F10** on a focused element or row to open the same menu from the keyboard.

When at least two pipes or junctions of the same type are checked, right-click one and choose **Bulk Edit Selected** to open the shared inputs in **Properties**.

Right-click a checked pipe or junction and choose **Export Selected CSV** to download its table's checked rows, including checked rows hidden by a filter.

Right-click a selected object and choose **Delete Selected** to delete the selection. Deleting multiple objects asks for confirmation. One **Undo** restores the entire group.

The **Solver iterations** card jumps to the solver diagnostics in **Results**. Choose **Back to Summary** to return to the KPI cards.

**Select All** replaces the selection with the pipes or junctions that match the current search. With an empty search, it selects every eligible row in the active table. **Clear Selection** also clears rows hidden by the search.

With a row ID or checkbox focused, **Ctrl+A** (**Cmd+A** on macOS) selects only visible rows with enabled checkboxes, including when **Show Selected Only** is on.

Press **Escape** on a focused Results row to clear the selection and keep the search, filters, and sort order.

Turn on **Show Selected Only** to review the checked rows in the active table. The search still narrows the view, and the row count shows how many selected rows are visible. Clear the search to review the entire bulk-edit selection. **Select All** continues to use the search even when the review toggle is on.

Choose **Export Selected CSV** to download the checked pipes or junctions in the active table's sort order, including checked rows hidden by the search. The CSV uses the displayed units and precision. When Results is **Out of date**, it exports the last successful solve shown in the table.

Choose **Export Filtered CSV** to download every pipe or junction that matches the active table's search, with the same sort order, units, and precision. The export uses the search even when **Show Selected Only** is on. An empty search exports every pipe or junction in the active table.

Choose **Export All Results** to download one ZIP containing `nodes.csv` and `pipes.csv`, plus separate CSVs for pumps, pressure-reducing valves, back-pressure valves, flow control valves, and orifices with solved results. The files use the displayed units and the last successful solve, regardless of search or selection.

The ZIP also contains `summary.txt` with the model name, display units, freshness of the results, and the solver warnings from the exported solve.

`schematic.svg` and `schematic.png` fit the entire network and use the schematic's current label preset, flow arrows, and hydraulic color scales with their legends. The PNG is rendered at twice the SVG dimensions, capped at 4,096 pixels on its longest side. Both images follow the schematic, which hides solved overlays when the hydraulic inputs are out of date.

`results-report.pdf` contains the summary, full schematic, and all exported results tables in the display units. It uses US Letter pages with repeating table headings where a table spans pages.

The models in **Examples** open and solve automatically. Choose **Worked example** in the view toolbar to open the exercise and its **Original** results. Edit the suggested input and choose **Run solver** to fill the **What-if** and **Change** columns. **Change** reports the signed difference in the selected units and as a percentage of the magnitude of the original value. A result already expressed as a percentage uses percentage points (`pp`) for its difference. The percentage change shows **n/a** when the original displays as zero. After another edit, the **What-if** and **Change** columns clear until the next successful solve. Choose the example again to restore the starting model. The editor starts with **Six-pipe loop**, which appears as **Reset six-pipe loop** while that example is open.

| Worked example | What-if exercise | Expected result |
|---|---|---|
| Single pipe | Reduce P1's diameter from 100 to 70 mm. | Head loss rises from 0.0013 to 0.0052 m and outlet gauge pressure falls from 68.51 to 68.47 kPa at the imposed 0.10 L/s. |
| Three reservoirs | Lower Middle's fixed head from 85 to 75 m. | P2 reverses from 20.02 L/s toward the junction to 14.49 L/s toward Middle. Junction gauge pressure falls from 820.48 to 742.19 kPa at the assumed 0 m elevation. |
| Six-pipe loop | Increase P2's diameter from 6 to 8 in (152.4 to 203.2 mm). | In SI display units, P2 flow rises from 23.34 to 26.44 L/s, P4 falls from 21.96 to 18.86 L/s, and N6 gauge pressure rises from 290.97 to 306.44 kPa. |
| Parallel pumps | Raise the Receiving reservoir's fixed head from 1,425 to 1,435 ft. | Total delivery falls from 6,675.57 to 6,570.06 US gpm. Head added by each pump rises from 159.45 to 166.83 ft. |
| PRV Case 42 | Raise PRV1's downstream gauge pressure setting to 1,500 kPa. | The valve goes from Regulating to Fully open. N8 reaches 1,497.57 kPa gauge. |
| BPV Case 44 | Raise BPV1's upstream gauge pressure setting to 1,250 kPa. | The valve closes and branch flow falls to zero. N10 reaches 1,236.16 kPa gauge. |
| FCV example | Raise FCV1's target from 200 to 1,200 US gpm. | The valve status changes from Regulating to Target unmet. Actual flow reaches 871.14 US gpm and the valve head drop is near zero. |
| Closed-loop example | Raise N20's liquid depth above the connection from 2 to 6 ft. | Pump suction and discharge pressures each rise by 1.73 psi. Circulation stays at 250.68 US gpm, and tank make-up stays at zero to reporting precision. |
| Fluid Zones example | In **Fluid zones**, increase the **Oil mixture** kinematic viscosity from 0.00004 to 0.00008 m²/s (40 to 80 cSt). | Mixture flow stays at 2.00 kg/s (2.38 L/s). N5 gauge pressure rises from 118.86 to 129.81 kPa and N9 rises from 93.74 to 96.87 kPa. |
| Submerged pump example | Lower N1's liquid depth above the connection from 2.03 to 1.23 m. | Flow drops from 5.56 to 5.19 L/s, head added rises from 4.86 to 5.14 m, and discharge gauge pressure drops from 67.43 to 62.37 kPa. |
| Vertical pump example | Raise PU1's discharge elevation from −20 to −18 m. | Static lift rises from 5 to 7 m and discharge gauge pressure drops from 202.09 to 182.51 kPa. The operating point is 11.82 L/s at 25.96 m bowl head in both runs. |
| Orifices example | Reduce the Sharp orifice diameter from 2.00 to 1.75 in. | The pressure drop increases from 0.844 to 1.440 psi at the imposed flow of 79.25 US gpm. |
| Orifice sizing example | Raise the Sharp orifice's target from 79.25 to 100 US gpm. | The required diameter grows from 1.257 to 1.412 in. With the modeled supply head and pipe losses, EPANET solves 98.40 US gpm at a 5.231 psi orifice drop. |

Select an element in the SVG schematic or in the **Results** dock to see its inputs and calculated results together in **Properties**. The pump operating point is marked on its SVG curve. Volumetric flows, including fixed demand, display in US gpm or L/s. Velocity displays in ft/s or m/s. Saved hydraulic inputs use the same SI fields as before.

After a hydraulic edit, **Properties** keeps the selected element’s last calculated readings and marks them **Out of date**. Choose **Run solver** beside the badge to refresh the readings while keeping the same element selected. A newly placed element waits for its first solve. A stale pump operating point is shown with the curve used for that solve, while the auto-orifice sizing preview follows the current inputs.

After re-solving an edited worked example, choose **Change** on the schematic and select **Units** or **Percent**. For each pipe flow and junction gauge pressure with both readings, **Units** shows what-if minus original in the selected display units. **Percent** divides that difference by the magnitude of the original and shows **n/a** when the original displays as zero. Pipe signs follow the **From → To** orientation. Turn off **Change** to return to the last label preset.

The **Change** legend identifies increases in green, decreases in rust, and differences that round to zero in gray. When **Percent** shows **n/a**, the color follows the change in **Units**.

Use **Labels** to choose **IDs only**, **Flow & Pressure**, **Flow & Velocity**, **Flow & Head Loss**, or **HGL**. **Node labels** and **Link labels** independently show or hide the IDs and solved readings for each. **Flow arrows** controls direction arrows separately. Click a symbol, ID, or link line in **Select** mode to open its inputs and calculated results in **Properties**. Zero flow shows a value without an arrow. Changing a hydraulic input clears the solved annotations until the next successful solve.

The **Selection** menu contains the node box and link selection modes. Solved pipe-flow labels include the pipe ID. In **Properties**, flow, pressure, and head inputs display two decimal places when idle and expose their full values on focus.

Hover over a node, pipe, pump, valve, or orifice to preview its ID and key solved readings without changing the selection, even with labels off. Pump and valve previews include the solved status. The preview marks retained readings **Out of date** after a hydraulic edit.

Use **Hover Tooltips** in the **Labels** menu to turn previews on or off. Hover highlights still work with previews off.

The editor remembers the label preset, node and link label visibility, flow arrows, pressure and velocity color scales, and **Hover Tooltips** in the current browser. These preferences are shared by models opened in that browser and restored when the editor reloads.

Zoom, pan position, and Pan mode are remembered for each example or named model in the current browser. **Fit to View** stays active after reload if it was the last view. **Snap to Grid** is remembered across models.

Choose **Reset View Settings** in **Labels** to restore the saved defaults. **IDs only**, node and link labels, flow arrows, and hover tooltips are enabled by default. Both color scales start off.

Open **Colors** to enable **Junction pressure** and **Pipe velocity** independently or together. The junction rings show gauge pressure, and pipe strokes show speed in either direction. The legends convert the fixed scale endpoints to the selected display units. The pressure ramp spans 20–50 psi and the velocity ramp spans 0–10 ft/s, with values beyond those endpoints using the endpoint colors. These ranges are for visualization. Flow arrows and label presets remain independently selectable.

Use the mouse wheel or **Zoom in** and **Zoom out** to inspect the schematic. **Pan** enables dragging with a mouse or touch. You can also drag blank space in Select mode using a mouse. **Fit to View** centers the full network. With focus on the schematic, use the arrow keys to pan, **+** and **−** to zoom, or **Home** to fit. Zoom keeps labels the same size on screen while spreading the network out.

In **Select** mode, drag a node to reposition it. Connected links and the solved results overlay follow as you drag. A layout change is saved with the model and preserves the entered pipe lengths and solved hydraulic values. Use **Escape** to cancel a drag, or **Move node** in Properties for keyboard placement.

Turn on **Snap to Grid** to align moved nodes to the visible dots. The grid moves with the schematic as you pan or zoom. Turning snapping on leaves existing node positions in place until you move them.

Choose **Box Select** and drag a rectangle around the nodes you want to move. Then drag any highlighted node to move the group. When snapping is on, the grabbed node aligns to the grid and the rest of the group keeps its exact spacing. Press **Escape** to cancel a drag or clear the group selection.

Use **Undo** and **Redo** for schematic and hydraulic input edits. Typing in a field counts as one edit until you leave the field or run the solver. Each completed drag or **Move node** placement counts as one step, including a drag of the whole selected group. Use **Ctrl+Z** or **Cmd+Z** outside input fields to undo and add **Shift** to redo. History lasts for the open model. Undo and redo of layout moves preserve solved values and redraw their labels at the restored positions.

Adding or deleting a pipe, pump, valve, or orifice is one undo step. Undoing a deletion restores the link with its endpoints and settings. Use **Box Select** and choose **Delete selected nodes** in **Layout** or **Properties** to remove a group and every link attached to it. You can also press **Delete** with the schematic focused. One **Undo** restores the nodes, their positions and selection, and all attached links.

For a single object, select it and press **Delete** with the schematic or its Results row ID focused. Deleting a connected node asks for confirmation before removing its links. The shortcut stays out of editable fields.

Use **Select links** to select or deselect pipes and equipment individually. Choose **Delete selected links** in **Layout** or **Properties**, or press **Delete** with the schematic focused. The nodes stay in place. One **Undo** restores all the links with their settings and selection.

Choose **Box Select links** and drag a rectangle to select the link lines it crosses. The node selection stays empty. When you release the rectangle, **Select links** is active so you can add or remove individual links.

Select at least two pipes to show **Bulk edit pipes** in **Properties**. Enter a diameter, a wall roughness, or both in the display units and choose **Apply to pipes**. Blank fields keep each pipe’s individual values. One **Undo** restores all inputs changed by that apply, and equipment in a mixed selection keeps its settings.

Use **Box Select** to select at least two junctions and open **Properties**. Enter an elevation, a fixed demand, or both in the display units and choose **Apply to junctions**. Blank fields keep each junction’s individual values. One **Undo** restores all values changed by that apply. Reservoirs and top-up tanks in the selection keep their settings.

Properties and Results both show **Out of date** when the inputs differ from the last successful solve. If Undo or Redo restores those inputs exactly, both panels use that solve again and clear the badges.

Select nodes with **Box Select**, then open **Align / Distribute**. Align two or more nodes into a row or column. With **Snap to Grid** on, the shared coordinate snaps to the grid. Distribute three or more nodes horizontally or vertically to space them evenly between the two outer nodes on that axis. Each arrangement is one undo step.

Use **Copy** and **Paste** or **Ctrl/Cmd+C** and **Ctrl/Cmd+V** to duplicate selected nodes and any pipes, pumps, valves, and orifices whose two endpoints are selected. The duplicate keeps its spacing and hydraulic settings, including pump curves and valve setpoints, and receives new IDs. The clipboard is available in the current schematic. The whole paste is one undo step, separate from connecting or editing the duplicate. After undoing or redoing a topology edit, the same solver freshness check applies.

Adding a node or deleting a node is one undo step. Undo a node deletion to restore its position and all of its connected links, including equipment.

The editor and command line use the same solver for a given model. The editor saves work through browser downloads, including draft models. To use another local port, append `-- 4174` to the startup command and open the printed address.

### Fixed-speed pumps

Choose **Add pump**, select the suction node first and the discharge node second, then enter at least two points in **Head–flow curve**. Use strictly increasing nonnegative flow and strictly decreasing nonnegative head. Under US customary units, pump flow uses US gallons per minute and head uses feet. Under metric units, they use liters per second and meters. EPANET uses straight-line interpolation between the entered points.

After solving, select a pump to see its operating point on the curve. The **Pump operating points** table shows the flow, head added, and status for every pump. Operating points beyond the entered flow range are flagged. A closed pump has no operating head reported. **Pump benchmark** opens the verified parallel-pumping example.

### Submerged pumps

1. Place a **Top-up tank** and a **Junction** at the pump discharge. Enter the tank elevation, liquid depth, and surface gauge pressure. Use zero surface gauge pressure for a vented tank.
2. Choose **Add submerged pump**, select the source tank, then select the discharge junction. Set **Pump inlet elevation** below the liquid surface and enter the head–flow curve. The inlet elevation starts at the tank connection elevation. Connect downstream pipes to the discharge junction.
3. Choose **Run solver** and select the pump to see its operating point, submergence, and inlet and discharge gauge pressures. The operating-points table also shows discharge pressure. **Submerged pump example** loads the Common 15 reconstruction.

The pump draws directly from the fixed-level tank and takes its fluid properties from that tank. The model uses hydrostatic inlet pressure and the selected junction's elevation for discharge pressure. It assumes negligible inlet loss. Pump drawdown, intake losses, and cavitation are outside this steady-state pump model.

### Vertical submerged pumps

Choose **Add vertical submerged pump**, then select the source tank and the discharge junction. Set **Pump inlet elevation** and **Pump discharge elevation** independently in the pump's properties. Editing the discharge elevation also updates the connected discharge junction. The inlet must be below the liquid surface and the discharge must be above the inlet.

Enter the **bowl head–flow curve**, column length, bore, roughness, and any column minor-loss coefficient. Enter the actual column length independently of the elevations. The result shows the bowl operating point, static lift from liquid surface to discharge, column head loss, and discharge gauge pressure. Use a bowl curve before column losses are deducted. **Vertical pump example** loads Common 16.

### Pressure-reducing valves

Choose **Add PRV**, select the upstream junction first and the downstream junction second, then enter the downstream **gauge pressure** setting, internal diameter, and optional fully open loss coefficient. Use pipes to connect any reservoir to a valve junction. EPANET requires separate outlet junctions for different PRVs and disallows PRVs connected directly in series.

After solving, select the valve or open the **Pressure-reducing valves** table to compare the setpoint and actual outlet pressure. The status comes from EPANET and distinguishes **Regulating**, **Fully open**, and **Closed**. The table includes valve flow. Choose **PRV Case 42** to load and solve the reference fixture.

### Back-pressure valves

Choose **Add BPV**, select the upstream junction first and the downstream junction second, then enter the upstream **gauge pressure** setting, valve diameter, and optional fully open loss coefficient. The app uses EPANET's pressure-sustaining valve (PSV). Use pipes to connect any reservoir to a valve junction. EPANET requires different upstream junctions for different BPVs and disallows two BPVs in direct series or a BPV directly at a PRV outlet.

Select a solved valve or use the **Back-pressure valves** table to compare setpoint and actual inlet pressure and see flow and EPANET status. Choose **BPV Case 44** to load and solve the example.

### Flow control valves

Choose **Add FCV**, select the upstream and downstream junctions in that order, then enter the target flow and valve diameter. The flow input uses US gpm or L/s, according to the unit selector. Model the valve as a link between junctions, with a pipe connecting any nearby reservoir to its junction. EPANET also requires separation between an FCV inlet and a PRV outlet, and between an FCV outlet and a BPV inlet.

The solved valve displays the target, actual flow, signed head difference from upstream to downstream, and EPANET status. **Target unmet** means the solver could not regulate at the requested flow. EPANET reports the resulting flow and can report reverse flow when downstream head drives it. This FCV uses zero fully open minor-loss coefficient. **FCV example** loads the reconstructed Common 10 reference.

### Fixed-diameter orifices

Choose **Add orifice**, select its two endpoints, and enter the opening diameter and a positive discharge coefficient. To place one in a pipe run, use two junctions for the orifice link and connect the pipe sections on either side. To model a discharge to a fixed-pressure boundary, connect the orifice to a reservoir or tank with the appropriate boundary head.

The coefficient is defined from permanent pressure loss using `|Q| = Cd · A · sqrt(2 · |Δp| / ρ)`, where `A` is the opening area. Use an effective coefficient for the permanent loss of an in-line orifice. A coefficient supplied for a flow meter's differential at its pressure taps uses a different pressure convention. A permanent-loss equivalent coefficient can exceed one, as it does for the rounded geometry in the reconstructed example.

Select the solved orifice or open the **Orifices** table to see flow, pressure drop, and head loss. Flow and loss are signed relative to the selected endpoint order. Pressure drop is the local dissipative loss, with any hydrostatic elevation difference excluded. Orifices support assigned fluid zones. **Orifices example** loads the reconstructed Common 17 comparison.

### Auto-sized orifices

Select or place an orifice, then choose **Auto-size diameter** under **Orifice sizing**. Enter a positive target flow, target permanent pressure drop across the orifice, and discharge coefficient. The required diameter appears immediately and uses the assigned liquid density or the model's default water density. **Run solver** uses that diameter as a fixed opening and reports the actual flow and loss under the network's boundary conditions. The targets stay in the saved model. Switch to **Fixed diameter** to keep the calculated opening and edit it directly.

When sizing for a flow between two fixed pressure boundaries, estimate the pressure available at the orifice itself. Account for pipe and fitting losses and static elevation before entering the target orifice drop. **Orifice sizing example** loads the Common 18 reconstruction and illustrates this pressure budget.

### Closed-loop systems

Use **Add top-up tank** to place a pressure reference. Enter its connection elevation, the liquid depth above that connection, and the gauge pressure at the liquid surface. Use zero surface gauge pressure for a vented tank. Connect the tank to a loop junction with a pipe, then complete the recirculation path with pipes and a fixed-speed pump.

Choose **Run solver** to see the pump operating point, pipe flows, and gauge pressures at the junctions and tank connection. **Tank make-up flow** is positive when the tank supplies the system and negative when it receives flow. A recirculating loop with one pressure reference and zero external demands has zero steady-state make-up flow. The tank's liquid depth and surface pressure stay fixed throughout the solve.

**Closed-loop example** loads and solves the vented-tank layout from Common 13. Edit the tank's liquid depth or surface pressure and solve again to see how the pressure reference shifts the loop pressures.

### Fluid zones

1. Open **Fluid zones** in **Properties** and choose **Add fluid zone**. Enter the fluid's name, density in kg/m³, and kinematic viscosity in m²/s. Multiply centistokes by 0.000001 to convert to m²/s.
2. Select a pipe or pump and choose its **Fluid zone**. Assign each reservoir or top-up tank its boundary fluid. At a junction, the selected fluid converts any imposed volumetric demand to mass and sets the density used to report the local head. Compare gauge pressures across zones.
3. Choose **Run solver**. Review the zone, mass flow, volumetric flow, and friction and minor-loss pressure in **Pipes**, and the gauge pressures in **Nodes**. Choose **Fluid Zones example** to start with the Common 14 mixer.

The solver uses each link's assigned density for static pressure and each pipe's assigned viscosity for Darcy–Weisbach friction. It conserves mass at junctions. At a mixer, assign the incoming fluids and enter the outlet mixture properties as their own zone. Properties are prescribed for steady, single-phase liquids. Enter known mixer or fitting losses with **Minor-loss K**.

**Add fixed-rate pump** represents an ideal positive-displacement pump in kg/s, as used in Common 14. The solver calculates the head required to impose that flow. A negative required head is flagged **Requires throttling**. Provide a pressure reference through pipes or fixed-speed pumps on both sides of a fixed-rate pump. Zoned fixed-speed pumps require a forward operating point. Pressure-reducing, back-pressure, and flow control valves are available on the EPANET path. They cannot be included in a fluid-zone or fixed-rate-pump solve.

## Model and results

- Set `schemaVersion` to `1`. Supply water density in kg/m³ and kinematic viscosity in m²/s.
- Use `reservoir` for fixed hydraulic head `headM`, `junction` for `elevationM` and `demandM3s`, and `top-up-tank` for connection `elevationM`, `liquidDepthM`, and `surfacePressurePa` (gauge). Positive junction demand means withdrawal. A negative demand means injection.
- EPANET solves the top-up tank as a fixed hydraulic grade at the connection elevation plus liquid depth plus surface gauge pressure head. Its result includes `headM`, `pressureGaugePa` at the tank connection, and signed `makeupFlowM3s`.
- Each pipe has an ID, `from` and `to` node IDs, `lengthM`, actual `diameterM`, absolute `roughnessM`, and optional `minorLossK`. Lengths, diameters, and roughness are all in meters. Each connected group needs a fixed-head reference, and EPANET requires at least one junction in the model.
- The optional `pumps` array contains links with `id`, suction node `from`, discharge node `to`, and a `curve` array of `{flowM3s, headM}` points. Results include the pump's `flowM3s`, `headGainM`, and `status`.
- Set `inletElevationM` on a curve pump to model a submerged installation. Its `from` must be a `top-up-tank` and its `to` a `junction` at the discharge port. The source tank supplies the pump's fluid properties. Results add `submergenceM`, `inletPressurePa`, and `dischargePressurePa`, with both pressures expressed as gauge pressure.
- Add a `column` object with `lengthM`, `diameterM`, `roughnessM`, and optional `minorLossK` for a vertical installation. The solver computes the bowl and column in series and reports the pump's `headGainM` as bowl head, plus `columnHeadLossM` and `staticLiftM`. At a vented source tank, discharge pressure head is bowl head minus static lift and column loss. A pressurized tank also contributes its surface gauge pressure head.
- The optional `prvs` array contains links with `id`, upstream junction `from`, downstream junction `to`, `diameterM`, `setPressurePa` (gauge), and optional `minorLossK`. Results include the valve's `flowM3s`, `setPressurePa`, `downstreamPressurePa`, and `status`.
- The optional `bpvs` array uses the same input fields. Its gauge setpoint applies at the upstream junction. Results include `upstreamPressurePa` for the actual inlet pressure along with `flowM3s`, `setPressurePa`, and `status`.
- The optional `fcvs` array contains `id`, upstream junction `from`, downstream junction `to`, `diameterM`, and `setFlowM3s`. Results include `flowM3s`, `setFlowM3s`, `headDropM`, and `status`.
- The optional `orifices` array contains `id`, `from`, `to`, `diameterM`, `dischargeCoefficient`, and optional `fluidZoneId`. Results include signed `flowM3s`, `headLossM`, and `pressureDropPa`. The EPANET path uses a fixed quadratic resistance with `K = 1/Cd²` based on velocity in the opening.
- For an auto-sized orifice, provide `targetFlowM3s` and `targetPressureDropPa` in place of `diameterM`. Results include `requiredDiameterM` alongside the actual flow and pressure drop.
- Flow, velocity, and pipe head loss are signed relative to the input pipe orientation. Positive reservoir supply is flow into the modeled network. Junction gauge pressure is calculated from the solved head, junction elevation, specified density, and standard gravity.
- An EPANET solve returns its maximum continuity residual, maximum link energy residual, and relative flow change. Limits are 1 × 10⁻⁷ m³/s, 1 × 10⁻⁵ m, and 1 × 10⁻⁵, respectively. Both solvers flag negative-pressure junctions. With fixed demands, a negative pressure can occur even when the numerical solution converges.
- Use the optional `fluidZones` array with `id`, `name`, `densityKgM3`, and `kinematicViscosityM2s`. Set `fluidZoneId` on each relevant pipe, pump, or node. Unassigned elements use `water`. For a zoned reservoir, optional `elevationM` defaults to zero and the boundary pressure comes from `headM - elevationM` times its fluid weight density. Provide `massFlowKgS` in place of `curve` for a fixed-rate pump.
- Zoned results identify the solver as `fluid-zones` and return link `massFlowKgS`, pipe `pressureLossPa` from friction and configured local losses, node `pressureGaugePa`, and diagnostic limits of 1 × 10⁻⁸ kg/s for junction mass balance and 0.01 Pa for pipe pressure balance.

An application can call `await solveNetwork(model)` from `solver.mjs` in Node.js.

## Verified benchmarks

The fifteen single-fluid cases passed with EPANET toolkit version code `20200`. Common 14 passed with the fluid-zone solver. The tolerances below are prototype comparison thresholds for these named fixtures. They allow for the precision of the published tables and differences between EPANET's loss approximations and the reference methods.

| Benchmark | Comparison | Maximum observed difference | Acceptance |
|---|---|---:|---:|
| Single pipe | Hagen–Poiseuille head loss | 0.000001015 m | 0.000002 m |
| Three reservoirs | Published reservoir flows | 0.0003601 m³/s | 0.0004 m³/s |
| Six-pipe loop | Published pipe flows | 0.0010 ft³/s | 0.002 ft³/s |
| Six-pipe loop | Published pipe head losses | 0.1671 ft | 0.20 ft |
| Six-pipe loop | Published hydraulic grades | 0.3276 ft | 0.35 ft |
| Six-pipe loop | Published junction gauge pressures | 0.1990 psi | 0.25 psi |
| Parallel pumps | Published total flow | 4.43 US gpm | 20 US gpm |
| Parallel pumps | Published head added per pump | 0.0533 ft | 0.5 ft |
| PRV Case 42 | Published N8 hydraulic grade | 3.8 × 10⁻⁹ m | 1 × 10⁻⁵ m |
| PRV Case 42 | Published pipe and valve flows | 0.000659 m³/s | 0.0015 m³/s |
| PRV Case 42 | Published pump heads | 0.0502 m | 0.10 m |
| BPV Case 44 | Published N10 hydraulic grade | 0.000128 m | 0.001 m |
| BPV Case 44 | Published pipe and valve flows | 0.000410 m³/s | 0.0005 m³/s |
| BPV Case 44 | Published junction gauge pressures | 0.709 kPa | 1.0 kPa |
| BPV Case 44 | Published pump head | 0.0053 m | 0.02 m |
| FCV Common 10 | Target flow | 0.000043 US gpm | 0.01 US gpm |
| FCV Common 10 | Valve head drop versus Colebrook calculation | 0.000162 m | 0.005 m |
| FCV Common 10, high target | Natural head balance at actual flow | 0.01543 m | 0.04 m |
| Closed loop Common 13 | Pump flow versus independent Colebrook balance | 0.220 US gpm | 1 US gpm |
| Closed loop Common 13 | Pump discharge head versus independent Colebrook balance | 0.0081 m | 0.03 m |
| Closed loop Common 13 | Maximum flow in the top-up branch | 9.09 × 10⁻¹⁴ m³/s | 1 × 10⁻⁸ m³/s |
| Fifteen EPANET cases | Maximum continuity residual | 3.29 × 10⁻⁸ m³/s | 1 × 10⁻⁷ m³/s |
| Fifteen EPANET cases | Maximum EPANET link energy residual | 1.12 × 10⁻¹¹ m | 1 × 10⁻⁵ m |
| Fluid Zones Common 14 | Inlet and outlet mass-flow targets | 1.2 × 10⁻¹³ kg/s or less | 1 × 10⁻⁸ kg/s |
| Fluid Zones Common 14 | Mixer pressure versus independent calculation | Less than 0.001 Pa | 0.01 Pa |
| Submerged Pump Common 15 | Required head at the published fixed flow | 0.0008 m | 0.03 m |
| Submerged Pump Common 15, lowered level | Curve operating flow versus Colebrook balance | 0.036 m³/h | 0.10 m³/h |
| Submerged Pump Common 15, lowered level | Discharge pressure versus Colebrook balance | 75 Pa | 250 Pa |
| Vertical Pump Common 16 | Operating flow versus independent Colebrook balance | 0.0033 m³/h | 0.05 m³/h |
| Vertical Pump Common 16 | N6 gauge pressure versus independent Colebrook balance | 20 Pa | 150 Pa |
| Orifices Common 17 | Pressure drops versus reference-guide correlations | 5.45 Pa | 8 Pa |
| Orifices Common 17, pressure driven | Sharp branch flow versus independent balance | 0.008 US gpm | 0.25 US gpm |
| Auto-sized orifices Common 18 | Solved pressure-driven flow versus assumed target | 0.032 US gpm | 0.05 US gpm |
| Auto-sized orifices Common 18 | Solved local drop versus Colebrook pressure budget | 5.66 Pa | 8 Pa |
| Tank to fixed demand General 02 | N2 gauge pressure versus Colebrook pressure budget | 189 Pa | 600 Pa |
| Gravity to three outlets General 03 | Tank and outlet flows versus independent branch balance | 0.0355 L/s | 0.05 L/s |
| Pipe replacement General 11 | Capacity gain versus independent branch balance | 0.482 percentage points | 0.8 percentage points |
| Pipe replacement General 11 | Capacity gain versus the reference's approximate 12% | 0.947 percentage points | 2 percentage points |

The single-pipe check uses a 300 m long, 100 mm straight pipe and 0.1 L/s fixed withdrawal. It also checks velocity, outlet head, and gauge pressure against the hand calculation.

The three-reservoir check uses Case 04 of the Pipe Flow Expert report, p. 8. The common junction elevation is unspecified. Its fixture uses 0 m as a placeholder, so the junction gauge pressure has no published target. The reservoir flow split is independent of that placeholder.

The six-pipe loop combines the dimensions and roughness from Larock, Jeppson, and Watters, *Hydraulics of Pipeline Systems*, Fig. 5.24, with pipe lengths shown on the Pipe Flow Expert Case 06 schematic, p. 10. The schematic gives P5 as 1,500 ft and P6 as 1,200 ft. Textbook Fig. 5.25 gives 1,200 ft and 1,000 ft for those pipes. The initial run with the Fig. 5.25 input produced about 9.23 ft of loss on P6 against 10.94 ft in the published table. The schematic reconstruction gave 11.02 ft. The benchmark compares that reconstruction with the report's published-results columns on pp. 10–11. Both network fixtures use water properties for approximately 10 °C and zero added minor losses.

The parallel pump fixture reproduces Pipe Flow Expert Case 03, p. 7, with two identical three-stage pumps sharing a 6,000 ft discharge line. Each EPANET pump curve uses six points at 100 US gpm increments from 3,000 to 3,500 US gpm per pump, sampled from the textbook's published composite polynomial in Example 2.5. The fixture holds the two reservoir heads at 1,350 ft and 1,425 ft and omits local losses as in the reference. EPANET produced 6,675.57 US gpm total and 159.45 ft head per pump, versus 6,680 US gpm and 159.4 ft. Each pump operated within the entered curve.

The PRV fixture reconstructs Pipe Flow Expert Case 42, pp. 63–64, using Larock, Jeppson, and Watters, Example 4.9 at a node 5 demand of 0.100 m³/s. The report gives 14.5827 psig alongside a 149 m hydraulic grade. Its schematic shows the outlet N8 at elevation 0 m. The fixture uses the published 149 m grade, which corresponds to 1,458.27 kPa gauge with the fixture's water density of 998 kg/m³.

The fixture uses Darcy–Weisbach equivalent roughness values obtained by matching each published `KQⁿ` pipe resistance at the initial flow listed in Example 4.6. The two segments of textbook pipe 5 use 200 m and 400 m and split its published resistance in proportion to length. The pump curves sample the quadratic fits to the textbook pump data over the range needed by the case. The original Pipe Flow Expert model file was unavailable. The benchmark checks the published flow numbers, including P2 by magnitude because the textbook's printed sign conflicts with its stated node balances. EPANET reported **Regulating**, an outlet grade of 149.000 m, and valve flow of 34.958 L/s against the published 34.3 L/s.

The BPV fixture reconstructs Pipe Flow Expert Case 44, pp. 67–68, from the schematic and Larock, Jeppson, and Watters, Figs. 4.10–4.13. The report describes N10's elevation as 70 ft, while the schematic labels it 70 m. The fixture uses 70 m, which is consistent with the published 12.2583 bar gauge and 195.00 m hydraulic grade. The textbook's 2,000 m valve branch is split into 800 m before the valve and 1,200 m after it. The pump curve samples a quadratic through the three published pump points. EPANET reported **Regulating**, 1,225.83 kPa gauge at N10, 5.751 L/s through the valve and 34.875 m pump head.

The Common 10 FCV fixture reconstructs the provided **10 Flow Control Valves.jpg** schematic. It shows two 100 ft pipes from a 10 ft water level to a zero-gauge-pressure outlet at elevation zero. The fixture interprets the imperial drawing's “FCV 200” label as 200 US gpm. The screenshot omits pipe and valve bore, pipe roughness, any additional local loss coefficients, and solved results. The fixture assumes 6 in internal diameters, 0.00015 ft pipe roughness, and zero additional minor losses. At 200 US gpm, EPANET returned **Regulating** and 9.3808 ft of valve head drop. An independent Colebrook calculation gives 9.3813 ft for the same inputs. Raising the target to 1,200 US gpm produced 871.14 US gpm and **Target unmet**. This verifies the behavior shown in the reference with the reconstructed inputs.

The Common 13 fixture reconstructs the right-hand layout in **13 Closed Loop Systems.jpg**, retaining the parallel paths, pipe lengths, and vented tank with its connection 10 ft above the loop and 2 ft of liquid above the connection. EPANET uses a separate pump link immediately before P16. The drawing omits solved results and several inputs. The reconstruction assumes 4 in internal bores, 0.00015 ft roughness, and equivalent minor-loss coefficients of 4 on P17, 3 on P19, and 2 on P21. The assumed pump curve uses 35, 28, 20, and 8 ft of head at 0, 100, 200, and 300 US gpm respectively. Smaller fitting losses are treated as zero.

The reconstructed pump ran at **250.68 US gpm** against **250.90 US gpm** from an independent Colebrook balance. Suction and discharge were **5.19 and 11.21 psi gauge**, respectively. The tank branch had zero make-up flow to reporting precision. Raising the tank reference by 8 ft raised the pressure head at every node by 8 ft and preserved each link flow within solver tolerance. These checks verify the behavior described in the reference using the documented reconstruction.

The Common 14 fixture uses the topology, pipe lengths, tank elevations and liquid depths, inlet mass rates, and Oil 1 density visible in **14 Fluid Zones.jpg**. The screenshot leaves several inputs and solved pressures unspecified. The reconstruction assumes a 50 mm bore throughout, viscosity of 30, 60, and 40 cSt for Oil 1, Oil 2, and the mixture, and densities of 880 and 840 kg/m³ for Oil 2 and the mixture. It represents the mixer and adjacent fitting losses with a lumped K of 28 on P8. Other fittings use zero added loss. The fixture is laminar in every pipe at its base operating point.

The inlet streams of **1.300** and **0.700 kg/s** combine to **2.000 kg/s**, or **2.381 L/s** at the assumed mixture density. Gauge pressure at N5, immediately upstream of the mixer, is **118.86 kPa**. An independent Hagen–Poiseuille calculation including the assumed mixer loss and receiving tank column gives the same value to reporting precision. Doubling mixture viscosity raises N5 pressure by **10.95 kPa** at the same fixed mass rates. A separate pressure-driven test checks that increased viscosity reduces freely solved flow.

The Common 15 fixture uses the 1 m inlet and the 2.03 m liquid depth stated in the prose of **15 Submerged Pumps.jpg**. The tank label in the drawing shows a different depth. The reconstruction uses the shown pipe lengths of 10, 2.7, and 15 m and the atmospheric outlet at elevation 3.7 m. With bore, roughness, and fitting losses unspecified, it uses a 52.5 mm bore, 0.04572 mm roughness, and a combined K of 1.25 selected to approximate the reported head at 20 m³/h. EPANET pipe losses plus the static rise give a required head of 4.859 m at the published fixed flow of 20 m³/h.

The curve model uses an illustrative curve tied to the published point of 20 m³/h at 4.86 m. Its computed operating point is 20.001 m³/h at 4.860 m, with 19.87 kPa gauge at the inlet and 67.43 kPa gauge at the discharge port. Lowering the liquid level by 0.8 m moves the operating point to 18.68 m³/h and reduces discharge pressure to 62.37 kPa gauge. An independent Colebrook calculation on the reconstructed system gives 18.71 m³/h and 62.30 kPa gauge for the lowered level.

The Common 16 fixture follows **16 Vertical Submerged Pumps.jpg**. It places the inlet at −28 m, the vented liquid surface at −25 m, and discharge N6 at −20 m. It uses the 8 m column and downstream pipe lengths of 1, 20, and 3 m to the atmospheric outlet at 0 m. The reference shows the head-balance equation and omits a bowl curve, pipe bores, roughness, loss coefficients, and solved values. The fixture uses an illustrative bowl curve, 100 mm bores, 0.04572 mm roughness, and minor-loss K values of 1.2 for the column and 1.0 for the terminal line.

The solved operating point was 42.544 m³/h at 25.965 m bowl head. Subtracting 5.000 m of lift and 0.316 m of column loss gives 20.649 m of pressure head at N6, or 202.09 kPa gauge. The independent Colebrook balance gave 42.547 m³/h and 202.07 kPa gauge. With boundary levels and pipe geometry fixed, lowering the inlet by 1 m increased inlet pressure by one meter of water head. Raising the discharge by 2 m decreased its pressure by two meters of water head. Both edits preserved flow within solver tolerance.

The Common 17 fixture follows **17 Orifices Defined Diameter.jpg**. The four branches each have two 100 ft pipes, 79.25 US gpm imposed flow, and a zero-head outlet. The screenshot omits the orifice geometry, pipe bores and roughness, and solved pressures. The fixture assumes 4 in pipe bores, 2 in orifice openings, and 0.00015 ft wall roughness. For the guide correlations it assumes a round-edge radius equal to the opening diameter, a 45° bevel with thickness equal to one quarter of the opening diameter, and a thick-edge plate thickness equal to three quarters of the opening diameter. The corresponding effective coefficients are 0.72206 sharp, 1.31644 round, 0.81006 bevel, and 0.84320 thick.

EPANET reproduced all four illustrated flows. The calculated pressure drops were 5.819 kPa sharp, 1.751 kPa round, 4.623 kPa bevel, and 4.267 kPa thick. They matched the guide correlations for the assumed geometry within 5.45 Pa. A pressure-driven version of the sharp branch used the head from a separate Darcy–Weisbach and orifice calculation and solved at 79.258 US gpm.

The Common 18 fixture uses the two 100 ft pipes, four inlet pressures of 5.7639, 3.9380, 4.8629, and 5.7224 psi gauge, and atmospheric outlets shown in **18 Orifices Auto Size.jpg**. The screenshot omits the required flow, pipe bores and roughness, profile dimensions, and solved diameters. The reconstruction assumes the 79.25 US gpm from Common 17 and reuses that benchmark's 4 in pipe bores, roughness, and effective coefficients. The coefficients stay constant for this test.

An independent Colebrook calculation allocates about 0.35654 psi of each branch pressure budget to the two pipes at the assumed target flow. Subtracting this pipe loss gives the target drop across each orifice. The resulting openings are 31.937 mm sharp, 26.219 mm round, 31.558 mm bevel, and 29.611 mm thick. With those openings and the schematic's boundary pressures, EPANET solved all four branches at 79.28 US gpm to two decimals. This verifies the fixed-coefficient sizing and network solve on the reconstructed layout.

General 02 models 870 imperial gpm (65.918 L/s) flowing from a vented tank with 6.5 m of liquid above the connection through a 300 m, 202.7 mm pipe. The reconstruction assumes 0.04572 mm wall roughness and zero added fitting loss. EPANET gives 5.095 m of pipe head loss and 13.76 kPa gauge at N2. Increase N2's demand to see the remaining pressure fall. [Pipe Flow Expert General 02](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=23)

General 03 uses a 14 ft supply head and three outlets at elevation 3.5 ft with 2.3 psi gauge backpressure. Fixed-head boundary nodes represent the outlet pressures. The reconstruction uses the shown pipe lengths and bores, 0.04572 mm wall roughness, and zero added fitting loss. EPANET delivers 3.730, 4.649, and 2.288 L/s at N5, N7, and N9. Increasing P8's bore redistributes flow toward N9. [Pipe Flow Expert General 03](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=24)

General 11 compares the existing parallel steel branches with a single PVC route under the same 10 m head difference. The reconstruction assumes steel bores of 303.2, 254.5, and 202.7 mm, a PVC bore of 306 mm, steel roughness of 0.04572 mm, PVC roughness of 0.0015 mm, and zero added fitting loss. EPANET gives 110.765 L/s for steel and 123.007 L/s for PVC, an 11.05% increase. The reference describes an increase of roughly 12%. Reduce the bore on all three PVC segments to see how the gain changes. [Pipe Flow Expert General 11](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=32)

### Isometric examples

**ISO 05 · Water Distribution** uses the six reservoir boundaries, 26 fixed withdrawals, 65 pipes, and four pump curves from the Pipe Flow Expert model. EPANET uses a separate pump link in series with each original pump-carrying pipe. The benchmark compares total demand, pump operating flows, and selected junction pressures against the saved reference case. [Pipe Flow Expert ISO 05](https://www.pipeflow.com/public/PipeFlowExpertSoftwareExampleSystems/html/Isometric05-WaterDistributionSys.html)

**ISO 07 · Fire Protection** uses the reference case with both supply pumps running, pressurized tank N43 at its specified level, three pressure-reducing valves, and 36 pressure-dependent sprinkler nodes. A check valve on P44 permits flow only toward the 20 psi relief outlet. Pump startup and changing tank level over time are outside this steady-state example. The benchmark compares sprinkler flows and junction pressures with the saved reference and checks relief direction. [Pipe Flow Expert ISO 07](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=48)

**ISO 08 · Fire Protection Water Mist** includes the original 36 nozzle branches, supply tank, and riser. The reference specifies a 70 bar pump pressure gain without a performance curve, so the steady-state fixture uses a nearly constant-head curve centered on that gain. The benchmark compares total discharge, a representative nozzle discharge, and riser outlet pressure with saved reference values. [Pipe Flow Expert ISO 08](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=49)

The **Drawing type** selector switches between a top-down Plan (2D) view and an Isometric projection of the same layout and node elevations. A link with endpoints at the same plan location appears as a ring in plan and as a vertical segment in Isometric when the elevations differ. Select two pipe-connected nodes at different elevations and choose **Layout → Stack nodes for riser** to give them a shared plan location. Stacking is undoable and changing views keeps the solved results. Pipe lengths remain hydraulic inputs, and the elevation scale is estimated for schematic display. The project file saves the drawing type.

**Labels → Elevation Labels** shows node elevations as `z` and the signed elevation change from each riser pipe's **From** node to its **To** node as `Δz`. Both use the current display units and update from the model inputs before re-solving. The toggle works independently of node and link IDs and is saved with the other view preferences.

Choose **Add Riser** in a node’s Properties or in the **Nodes** menu. Enter a positive rise or a negative drop in the displayed length units. The editor creates a junction directly above or below the starting node and connects it with a pipe whose length is the absolute height change. The new pipe uses the standard pipe diameter and roughness defaults. Undo or Redo applies to the junction and pipe together.

A vertical pipe’s **Rise or drop** field in **Properties** changes the To node’s elevation relative to the From node and sets the pipe length to the absolute height change. Editing the field records both changes in one Undo step.

Add **Fire Sprinkler** and **Pressurized Tank** through the node tools. A fire sprinkler discharges to atmosphere according to its rated flow and rated gauge pressure at the specified elevation. Its calculated results include inlet pressure and discharge. A pressurized tank takes connection elevation, liquid depth, and gas pressure above the liquid, and reports connection pressure and signed outflow. The sprinkler model uses EPANET and works with a single fluid.

- [Pipe Flow Expert non-compressible verification report](https://www.pipeflow.com/public/documents/PipeFlowExpertNonCompressibleResultsVerification.pdf)
- [Pipe Flow Expert Case 42](https://www.pipeflow.com/public/documents/PipeFlowExpertNonCompressibleResultsVerification.pdf#page=63)
- [Pipe Flow Expert Case 44](https://www.pipeflow.com/public/documents/PipeFlowExpertNonCompressibleResultsVerification.pdf#page=67)
- [Pipe Flow Expert Common 10, Flow Control Valves](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=16)
- [Pipe Flow Expert Common 13, Closed Loop Systems](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=19)
- [Pipe Flow Expert Common 14, Fluid Zones](https://www.pipeflow.com/public/documents/PipeFlowExpertExampleSystems.pdf#page=20)
- [Pipe Flow Expert Common 15, Submerged Pump](https://www.pipeflow.com/public/PipeFlowExpertSoftwareExampleSystems/html/Common15-SubmergedPump.html)
- [Pipe Flow Expert Common 16, Vertical Submerged Pump](https://www.pipeflow.com/public/PipeFlowExpertSoftwareExampleSystems/html/Common16-VerticalSubmergedPump.html)
- [Pipe Flow Expert Common 17, Orifices Defined Diameter](https://www.pipeflow.com/public/PipeFlowExpertSoftwareExampleSystems/html/Common17-OrificesDefinedDiameter.html)
- [Pipe Flow Expert Common 18, Orifices Auto Size](https://www.pipeflow.com/public/PipeFlowExpertSoftwareExampleSystems/html/Common18-OrificesAutoSize.html)
- [Pipe Flow Expert guide, orifice loss correlations](https://www.pipeflow.com/public/documents/PipeFlowExpertUserGuide.pdf#page=258)
- [Larock, Jeppson, and Watters textbook, parallel pumps in Example 2.5](https://repo.poltekbangsby.ac.id/id/eprint/594/1/Hydraulics%20of%20Pipeline%20Systems%20%28%20PDFDrive%20%29.pdf#page=32)
- [Larock, Jeppson, and Watters textbook, figures 5.24–5.26](https://repo.poltekbangsby.ac.id/id/eprint/594/1/Hydraulics%20of%20Pipeline%20Systems%20%28%20PDFDrive%20%29.pdf)
- [EPANET network model and friction calculation](https://usepa.github.io/EPANET2.2/3_network_model.html)
- [EPANET hydraulic equations and convergence](https://usepa.github.io/EPANET2.2/12_analysis_algorithms.html)
