# Notes for extending this

How to use the diagrams is in [LANDSCAPE.md](LANDSCAPE.md) and [WHITEBOX.md](WHITEBOX.md). This file is about the inside of
the two scripts in `lib`.

## Both scripts

Each file has two parts:

1. **Layout**: pure functions without DOM. `layout(...)` takes measured sizes and returns positions and SVG paths.
2. **Elements**: custom elements that read the HTML, measure the boxes, call `layout` and draw.

The scripts share no code, so that a page can import just one file. The whitebox layout started as a copy of the landscape
layout, and these functions still correspond. **A fix in one is probably needed in the other:**

| Function | Does | Difference |
|---|---|---|
| `orderLayers` | reorders within columns to reduce crossings | the whitebox also counts the rows of a box, and after a swap only compares the lines of the two boxes (faster, same result) |
| `edgePath` | SVG path per line | none, keep it the same |
| `assignPorts` | spreads line ends along the sides of a box | the landscape bundles the lines of a topic or call; the whitebox spreads them per row |
| `assignY` | final y positions | the whitebox also computes the top and bottom of the microservice |
| `assignX` | final x positions | the whitebox also computes its left and right border |

### Decisions

- **Lanes are nodes in the layout.** A line that has to cross a column gets a node there. This is what keeps lines out of
  boxes. Curves are drawn only in the gaps between columns.
- **SVG instead of `border-shape`**: see [LANDSCAPE.md](LANDSCAPE.md). Worth reconsidering only if CSS can route around
  boxes one day.
- **Classic script, not a module**: Chrome blocks module scripts on `file://`.

### Pitfalls

- Keep column x positions whole numbers. Fractions made the last path segment run backwards and flipped arrowheads.
- `offsetWidth` rounds down, hence the `+ 1`; without it text wrapped in Firefox.
- New attributes that affect the drawing must be added to `attributeFilter` in `connectedCallback`, or live edits won't
  redraw. Never add `style`: drawing sets it, so every redraw would trigger the next one.

### Testing

- After every layout change run the test of that script: `node test/landscape-layout-fuzz.mjs` or
  `node test/whitebox-layout-fuzz.mjs`. They find the layout code through the `const PORT_SPACING` line and the "Elements"
  divider comment, so keep those two.
- Then look at the examples of that diagram in Chrome and Firefox. Safari is untested.
- Headless Chrome with `--virtual-time-budget` can miss redraws after the first one. Test live changes in real time.

## Landscape

`layout(services, connectors)`; a connector is a Kafka topic or a REST call. Steps in order:

| Function | Does |
|---|---|
| `assignServiceLayers` | service columns by longest path; edges that close a cycle are ignored and so run backwards |
| `connectorLayer` | puts each connector in a gap between columns |
| `connect` (inside `layout`) | adds the lanes |
| `orderLayers`, `assignPorts`, `assignY`, `assignX`, `edgePath` | see above |

- **Topics and REST calls are nodes in the layout**, not labels on lines. Labels therefore never overlap, and fan-out, backward events and
  self-consumption need no special cases. The layout doesn't know which of the two a connector is; only `#read` and
  the styles do. A caller counts as producer, the called service as consumer, so callers end up left of what they call.
- **`href` is a real link** in the shadow DOM of `micro-service`, stretched over the box, not a click handler. Opening in a
  new tab and the keyboard therefore work. The link takes the focus, so the service itself then has no `tabindex`.
  The price: text in such a box can't be selected.
- A service that consumes its own topic has two lines between the same two nodes. Use the edge's own `steps`; don't look
  a segment up by its end nodes.

Known limits:

- Long event chains get wide; `fit` then makes the text small.
- The layout only runs left to right.
- A REST call ends at the service, not at the row of the called endpoint.

## Whitebox

`layout(nodes, links, header)`; `header` is the size of the title. A node may have `rows`, and links name nodes or rows. The columns are fixed except for the parts:

| Column | Node kind | Elements |
|---|---|---|
| 1 | `source` | `cron-job`, and the topics and systems of inbound ports |
| 2 | `in` | `inbound-rest`, `inbound-kafka`, `inbound-port` |
| 3 and up | `part` | `service-part` with its `part-section`s, in as many columns as needed |
| second to last | `out` | `outbound-rest`, `outbound-kafka`, `outbound-port` |
| last | `target` | topics and systems of outbound ports |

Steps in order:

| Function | Does |
|---|---|
| `assignColumns` | part columns by longest path, starting at the parts behind inbound ports |
| `layout` itself | adds the lanes |
| `orderLayers`, `assignPorts`, `assignY`, `assignX`, `edgePath` | see above |

Decisions:

- **The border runs through the middle of the two port columns.** It is computed from them, so the ports always sit on it.
- **Cycles between parts** are broken in the direction of the data: the search starts at the inbound ports, and the edge that
  closes the cycle runs backwards.
- **Two exceptions to the longest path**: a part that only leads to outbound ports moves to the last part column. A part
  without input moves next to the first part it calls.
- **Topics and systems are not elements of their own.** `#read` creates their boxes from the `topic` and `system` attributes;
  ports on the same side with the same value share one. A topic that is both consumed and produced appears on both sides.
- **Cron jobs are elements**, because they have a name and a schedule and choose their ports with `to`. They are ordinary
  `source` nodes, so the layout has no special case for them.
- **Sections are rows of their part, not nodes.** `layout` moves only whole boxes; a row just says where on the box a line
  attaches (`anchors`). The title is a row as well, for the lines of the part itself. The rows keep the order of the HTML,
  so an unfortunate order there costs crossings.
- **Hover follows the whole way of the data**, upstream and downstream, not only the direct neighbours. Within a part it
  stays in the section it arrives at; lines at the title count for all sections (`linesOf`).
- **Lines have a halo** in the background colour, so that a line visibly passes over another one. Lines outside the border need
  the page colour instead (`isOutside`).

Pitfalls:

- Drawing overwrites the inline `style` of ports, parts, sections and cron jobs. Style them with the `--mw-*` variables.
- The boxes for topics and systems are created again on every redraw, so don't keep references to them.
- An element class can be registered only once, hence the empty subclasses in `customElements.define`.

To add another element:

1. Write its class and register it.
2. Add it to `INBOUND` or `OUTBOUND`, or to `kindOf`. For a new kind, also say in `LEADS_TO` what its `to` may name.
3. Add its attributes to `attributeFilter`.
4. A new kind also needs a column in `assignColumns`, and nodes of that kind in the test.

Known limits:

- Many parts in a row get wide; `fit` then makes the text small.
- Lines have no labels, and the layout only runs left to right.
- Parts can contain sections, but not other parts, and sections cannot contain anything.
- Lines between sections of the same part are not possible.

## Possible extensions (none decided)

- Landscape: grouping or colouring services by team or domain.
- Whitebox: grouping parts, for example by layer or module.
- Both: extra topic details such as schema, partitions or dead-letter topics.
- Both: generating the HTML with a program from real sources (AsyncAPI, OpenAPI, application configuration). The skill in
  `skills` does it by reading the code.
- Skill: a reference for Spring.
- Both: top-to-bottom layout, zoom and pan, SVG or PNG export.
