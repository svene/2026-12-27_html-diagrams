# Notes for extending this

Usage and the comparison with the articles are in `LANDSCAPE.md`. This file is about the inside of `lib/microservice-landscape.js`.

## How it works

The file has two parts:

1. **Layout**: pure functions without DOM. `layout(services, topics)` takes measured sizes and returns positions and SVG paths.
2. **Elements**: custom elements that read the HTML, measure the boxes, call `layout` and draw.

Layout steps, in order:

| Function | Does |
|---|---|
| `assignServiceLayers` | service columns by longest path; edges that close a cycle are ignored and so run backwards |
| `topicLayer` | puts each topic in a gap between columns |
| `connect` (inside `layout`) | adds "lane" nodes wherever a line has to cross a column |
| `orderLayers` | reorders within columns to reduce crossings |
| `assignPorts` | spreads line ends along the sides of a box |
| `assignY`, `assignX` | final positions |
| `edgePath` | SVG path per line |

## Decisions

- **Topics are nodes in the layout**, not labels on lines. Labels therefore never overlap, and fan-out, backward events and
  self-consumption need no special cases.
- **Lanes are nodes too.** This is what keeps lines out of boxes. Curves are drawn only in the gaps between columns.
- **SVG instead of `border-shape`**: see `LANDSCAPE.md`. Worth reconsidering only if CSS can route around boxes one day.
- **Classic script, not a module**: Chrome blocks module scripts on `file://`.

## Pitfalls

- Keep column x positions whole numbers. Fractions made the last path segment run backwards and flipped arrowheads.
- `offsetWidth` rounds down, hence the `+ 1`; without it text wrapped in Firefox.
- A service that consumes its own topic has two lines between the same two nodes. Use the edge's own `steps`; don't look
  a segment up by its end nodes.
- New attributes that affect the layout must be added to `attributeFilter` in `connectedCallback`, or live edits won't redraw.

## Testing

- `node test/landscape-layout-fuzz.mjs` after every layout change. It finds the layout code through the `const PORT_SPACING` line and
  the "Elements" divider comment, so keep those two.
- Then look at examples landscape-01 to landscape-03 in Chrome and Firefox. Safari is untested.
- Headless Chrome with `--virtual-time-budget` can miss redraws after the first one. Test live changes in real time.

## Known limits

- Long event chains get wide; `fit` then makes the text small.
- Only Kafka connections are drawn, and the layout only runs left to right.

## Possible extensions (none decided)

- REST calls between services, in a different line style. They would need a node or label of their own in the layout.
- Grouping or colouring services by team or domain.
- Extra topic details such as schema, partitions or dead-letter topics.
- Generating the HTML from real sources (AsyncAPI, OpenAPI, application configuration).
- Top-to-bottom layout, zoom and pan, SVG or PNG export.
