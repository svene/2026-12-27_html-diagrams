# Microservice diagrams in HTML

Custom elements for drawing microservices. You write HTML that says what is connected; positions and lines are computed.

| Diagram | Shows | Documentation |
|---|---|---|
| Landscape | several microservices, their REST endpoints, and the Kafka topics and REST calls that connect them; a click can open a service's whitebox | [LANDSCAPE.md](LANDSCAPE.md) |
| Whitebox | the inside of one microservice: incoming ports, inner parts, outgoing ports | [WHITEBOX.md](WHITEBOX.md) |

## Use

Copy the folder `lib` and import what the page needs:

```html
<link rel="stylesheet" href="lib/microservice-page.css">
<script src="lib/microservice-landscape.js" defer></script>
<script src="lib/microservice-whitebox.js" defer></script>
```

- `microservice-landscape.js` and `microservice-whitebox.js` are independent of each other. Both can be used on the same page.
- `microservice-page.css` is optional. It styles the page around the diagrams (font, margins, light and dark); the styles
  of the diagrams themselves are in the scripts.
- No dependencies, no build step. Pages work when opened directly from disk.

## Diagrams from existing code

A skill for Claude Code draws the diagrams from the code of a Quarkus or TTA project: see [SKILLS.md](SKILLS.md).

## Folders

- `lib`: the scripts and the page stylesheet
- `examples`: example pages, `landscape-*.html` and `whitebox-*.html`; open them in a browser
- `skills`: the skill that draws diagrams from code
- `test`: layout tests, run with `node test/landscape-layout-fuzz.mjs` and `node test/whitebox-layout-fuzz.mjs`

To change the scripts themselves, see [NOTES.md](NOTES.md).
