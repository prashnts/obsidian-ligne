# ligne

Metro-map lines over Excalidraw: octilinear legs with round bends, trunk/branch/dotted lines,
branching, extending, stations (label lines `key: value` = data) and a text graph export; cables,
ribbons, jackets and coax true to size with their connectors, harness joints, flowchart blocks and
nomnoml import. A web page and an Obsidian plugin (on top of the Excalidraw plugin). `src/core/` is
dependency-free geometry + graph, reusable elsewhere.

    npm run dev       # web page on :4240, rebuilds on change
    npm test          # core + line tests (node:test, no browser)
    uv run --project ~/repo/projects --group ui python tools/shot.py [name]   # → ~/limn-shot/ligne/

Tool: `m` or the toolbar button toggles; it holds Excalidraw's line (or arrow) tool, so colour, width,
dash, sloppiness, fill, arrowheads come from Excalidraw's style panel (remembered for ligne; `i` or
Alt-click takes a line's style). Excalidraw's shortcuts (undo, delete, copy) keep working meanwhile.
Click stops; the line is previewed rounded as it will be; the first leg goes the way the pointer leaves
the stop (`b` swaps); a near miss that would leave a tiny jog lines up instead. Click the last stop
again (or double-click, Enter) to end; end on the first stop for a zone; `Backspace` /
Ctrl-Z takes back a stop; idle, `Esc` (or `v`) selects with Excalidraw's selection while ligne stays on
(its keys act on the selection; `Esc` with nothing selected: back to drawing). Start on a line to branch (tube-map fork, trunk style); on its end to extend
it in its own style; end on a line (or loop back onto the line being drawn) for a junction. Drag a
waypoint to move it (both its legs stay at 45°); drag a leg to move it sideways (its neighbours stretch,
a leg pushed flush drops out), ⇧-drag to put a jog in it; double-click a bend to take it out. In select
mode a line that is not selected is edited the same way (a click selects just it); a selected one moves. Beside a line the pointer snaps to its free lanes,
harder along the leg being drawn, and holds a lane once on it: the new line follows bend for bend and
joins / leaves at 45°. Lines sharing lanes are a stack (Excalidraw group); double-click picks the one
line under the pointer, in ligne or not. Hold Ctrl/Cmd (or `n`) to place anywhere. Bend radius
(0 = sharp): slider or `[` `]`, for the line being drawn, else the selected lines.
A closed line is a zone, under the lines it crosses.

## Ink: drawing by hand

The pen button (bottom right; command *Draw by hand*) opens a layer for a pencil and fingers over the
drawing; on the page it opens by itself on a touch screen, and a pen put on Excalidraw's canvas opens it
too, unless it was closed on purpose. It has a renderer of its own and keeps Excalidraw folded to one pixel
meanwhile, so a stroke costs the same however full the page is. Everything it makes is plain Excalidraw
(`freedraw`, `line`, `arrow`, `image` ...): files open anywhere, without this plugin. `src/ink/` holds it.

- Pen draws; one finger pans, two zoom and turn the paper, also while the pen draws. The chip at the top
  right tells the zoom and the angle; a tap: upright, then 100 %. (Turning can be off.) A resting hand does
  nothing, and what it moved before the pen landed is taken back. Two fingers tapped: undo; three: redo (can
  be off).
- The pen and the shapes keep their width on the screen at any zoom (can be off, per tool); the other tools
  draw in the paper's units.
- Pen rested at the end of a stroke: a line, a polyline, a box, a circle, an ellipse or an arrow is offered over
  it. Lift to keep it, draw on to go on with your own line; undo brings your own line back. Writing is left
  alone. (Can be off, in the pen's card.)
- A finger rested on something takes it up, with any tool; rested on the paper it is the lasso, for once: the
  finger draws it, or lifts and the pen does. At the edge of the screen the view goes along with what is moved.
- What is locked is only taken by the lasso (or a tap with it) if nothing else is there, and can be unlocked;
  the strip over a selection locks.
- Magnifier: circle a part of the drawing and it shows up larger beside it, to draw on; a slider makes it
  lighter. A finger moves it (what was drawn on it goes along), a corner makes it bigger, its ring moved looks
  elsewhere, *look again* takes what is there now. It is a circle, a line and a picture for Excalidraw.
- Pen, nib, marker, highlighter, fill, shapes, text; rubber (cuts, or whole strokes), lasso, magnifier. A second tap
  on a tool: its weights (hold one to replace it), opacity. Drag the bar's grip to put it on another edge.
- One colour for all of them, on the bar: a tap opens the palettes, the dropper and the picker; the four
  beside it are the ones drawn with last. It also colours what is selected.
- Pictures lie lowest, then fills, markers, and lines on top, whatever came first (*goes under the lines* in
  the marker's and the fill's card; off: as drawn). A stroke looks the same while it is drawn and after.
- Paper: colour; squares, dots, graph, lines or isometric; snapping; a ruler (a finger in its middle moves
  it, near an end turns it; the pen follows its edge).
- Pictures (button, paste, drop): crop, mirror, grey, light and dark, a plain background taken out (touch
  what else should go).
- Keys: `p` `n` `m` `h` `f` `e` `s` `l` `a` `t` tools, `c` colours, `i` dropper, `[` `]` weight,
  space or the middle button pans, Ctrl + wheel zooms.

Checks: `tools/ink.py` (made-up pen, palm and fingers, in the page or in Obsidian), `tools/ink-view.py`
(zoom, turning, widths), `tools/ink-colour.py` (colour, stacking, dark mode), `tools/ink-live.py`
(a stroke does not change when the pen is lifted), `tools/ink-lens.py` (shapes, magnifier, finger lasso),
`tools/ink-app.py` (Obsidian's mobile layout). Icons: Material Design Icons (Apache 2.0). The nib's outline follows
perfect-freehand (MIT, Steve Ruiz), so that it looks the same as in Excalidraw.

## Modes and keys of ligne

Modes: `v`/`Esc` select, `l` lines, `s` stations, `t` labels, `x` perfboard (the mode key again: back to
lines). Each panel button shows its own key; `?` lists them all.

Snapping: stops and dragged bends line up with waypoints, stations and shapes (pink guides; horizontal
and vertical across the page, diagonals nearby); `g` grid: off, square (Excalidraw's), isometric (legs
at 30°/90°/150°, lattice shown). While ligne is on, Excalidraw's own object snapping is on too, so
shapes moved with its tools get its smart guides. Lane gap (slider, `-` `=`): a line beside another set
further out; in select mode `-` `=` move the selected lines out / in on their lanes.

Line bodies (`w` on/off, `⇧W` next, or the popover): twisted round / zigzag, colour checks, chevron band
(git-flow style, width slider), ribbon, FFC, jacket. The popover edits the selected lines when there
are some (its *For* row says which), else sets up the next line. Twisted ends fan out evenly (popover:
start / end / both, spread, length): 45° out, then side by side. A jacket is a round sheathed cable
true to size (2.5–8 mm, wires inside in USB or other colours, shield); its ends: stripped (braid,
spread wires, tinned tips), into a Dupont F / M, JST, SH or MX housing, or a USB-C, USB-A, micro-B,
barrel, 3.5 mm or RJ45 plug. *coax*: RF cable true to size (1.13 mm, RG178, RG316, RG174, LMR-100,
RG58, LMR-195, LMR-240, LMR-400, each in its usual colour), ends stripped (braid, dielectric, centre
conductor) or an SMA / RP-SMA plug or jack, U.FL, MMCX, N, F (satellite) or BNC. Strands in the stroke colour and Excalidraw's background
colour (white checks when none); stacked cables keep a gap. Near a cable, drag a strand's end dot to bend
its leg out to a pin; drop it back to reset.
Flat cables (*ribbon* / *ffc*) are drawn true to size at 96 dpi (× 1/2/4), so folds show as they will be:
silicone ribbon by AWG (32/30/28/26, `e`; black with a white stripe on wire 1 in the stroke colour, or
Qwiic, Grove, rainbow colours in the popover), FFC by pitch (0.5/1 mm). `b` folds at the next corner (at
the first stop: starts back up): the cable turns over, the back shows; `⇧B` swaps the bend. `c` cycles
the connector at both ends (none, Dupont, JST PH, SH, MX 1.25; FFC: ZIF), or at the end under the
pointer. A cable with connectors keeps a straight run for them: the bend next to a short end leg slides
back (shown as you draw; still too short: dashed red). At a flat cable's end, click a wire: a bundle of it goes on (click another wire: up to it; all
of them, or ⇧-click: the cable itself). Drag a wire to fan it out; click a fanned wire: a plain line
goes on from it. Click a cable's body to branch off it. By the pointer, a hint says what a click does.
Harnesses: `j` (join) and start on a line's end: the new line, in the body set up now, goes on from
there under a sleeve (heat-shrink, moulded boot or butt splice; ends popover). On a ribbon it starts at
the wire clicked, on a jacket at its next wire, a plain line in that wire's colour: a ribbon or jacket
turns into a pigtail of loose wires, a coax into another coax. The sleeve belongs to the line that ends
(its connector there goes); the joined lines start under it and follow when it moves.
Text along a line, repeated (knocked out of thin lines, inside thick ones): label tool *along* (`⇧T`). `d` direction
chevrons, `a` arrowheads. Colours popover: eight metro colours, and signal colours by use (power, ground, data in light navy,
clock in mid-light green, analog, control, RF); *by net*: a net label or flag on a line colours it by
its name (SDA, MOSI, TX: data; SCL, SCK: clock; GND; 3V3, VBUS; CS, RST; A0; ANT); *next*: each new line
takes the next metro colour. Ribbons and jackets have an *own* wire set: each wire a signal colour (Qwiic
order to start), clicked through in the popover. Ends popover: each end plain, a bar (terminus), an open dot or a disc; casing:
a band of the paper colour under the line, so a line crossing on top shows a gap.

`s` stations (`1-4` stop/interchange/commit/net flag, `b` boxed label), following their line's colour.
An interchange clicked on a stack is a capsule across all its lines, at the stack's angle (a ring on a
lone line); dragged from one line to another (on the grid's directions), a capsule between them.
`t` labels: `1-7` text, box, rounded box, net label (KiCad local: on the wire), flag (KiCad global: at a
line end, pointing away), along (click a line: its repeated text), pill (a capsule in the line colour,
`f`: outlined); on a line or beside it (`b`); `f` solid. Beside a line, a label goes on the pointer's
side, off the outer edge of its stack, and slides along clear of the labels already there; labels and
station names read level, along the line (45° on diagonals, 90° on verticals) or across it (panel); font and
size in the popover (Cascadia mono by default). Boxes are Excalidraw containers: double-click edits,
Excalidraw turns and moves them; `r` / `⇧R` in select mode turns the selection 90° / 45°.
`q` blocks: `1-9`, `0` process, decision, terminator, data, document, database, folder, table, text,
icon: click (its usual size) or drag its box, then its text. A line started on a block leaves from the
port (middle of a side) nearest the pointer, square to it; ending on one it comes in square. Lines
docked on a block follow it when it moves, routed afresh on the grid when their legs no longer fit.
`x` perfboard: `1` drag out a board (2.54 mm holes, true size ×1/2/4), `2-9`, `0` resistor, cap, diode,
LED, male pin header, female socket, DIP, TO-92, module: click the first hole, then the last (TO-92: its middle), then ref and value
(`R3 10k`). Lines over a board snap to its holes (wires). Parts moved or turned with Excalidraw go back
onto the holes.
`y` tidy, on the selected lines (else all): own bends at the radius most of them have, tiny jogs out,
legs long enough for their arcs, room for connectors and joints; shown over the old lines (dashed red)
until Enter (or `y`) keeps it as one step, Esc drops it.
Import (sheets popover): a nomnoml diagram (`[A] -> [B]`, `[<database> Log]`, `[Api|url;token|get()]`,
`-->` dashed, `<->`, `-:>`, `o->`, end labels, `#direction: right`) laid out in layers: its nodes as blocks,
its links as lines docked on them.
`k` legend, `p`/`P` A5/A6 frame (`o` landscape). `⇧C` copies the selection (else all) as SVG; the
graph as text is in the sheets popover.

Lines carry a ligne id (`lid`), so links, branches and stations survive Excalidraw's re-id on paste;
older drawings are relinked by geometry when opened.

## Install

- **Obsidian, from GitHub:** install the community plugin *BRAT* (Obsidian42 - BRAT), then
  *BRAT: Add a beta plugin* → `prashnts/obsidian-ligne`. It takes main.js, manifest.json and styles.css
  from the latest release and can keep them updated. Needs the Excalidraw plugin.
- **By hand:** unzip `ligne.zip` from a release into `<vault>/.obsidian/plugins/`, enable *ligne*.
- **Demo:** https://prashnts.github.io/obsidian-ligne/ (opens on a sample drawing; `?sample` to get it
  back, `?blank` for an empty page; drawings stay in the browser).

## Obsidian

Needs the Excalidraw plugin; ligne mounts on its drawings and uses its Excalidraw bundle.
Commands: *Toggle the line tool*, *Copy the graph as text*.

    npm run build     # also installs into test-vault/
    npm run headless  # isolated Obsidian on test-vault (CDP :9334); first time, trust the vault:
    node tools/cdp.mjs eval "[...document.querySelectorAll('.modal button')].find(b=>/trust/i.test(b.innerText)).click()"
    node tools/cdp.mjs do "key m; click 400,300; click 700,450; key Enter"   # real input steps
    node tools/cdp.mjs shot ~/limn-shot/ligne/obsidian.png
    npm run release   # release/ligne.zip → <vault>/.obsidian/plugins/ligne/

Release: `npm version 0.4.3`, tag `v0.4.3`, `git push --follow-tags` (tag = manifest version, `v`
optional); the release workflow tests, builds and attaches main.js, manifest.json, styles.css and ligne.zip.
