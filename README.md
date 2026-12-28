# Microservice landscape diagrams in HTML

For the inside of a single microservice, see [WHITEBOX.md](WHITEBOX.md).

Custom elements for drawing microservices, their REST endpoints and the Kafka topics that connect them.
One file (`lib/microservice-landscape.js`), no dependencies, no build step. Pages work when opened directly from disk.

```html
<script src="lib/microservice-landscape.js" defer></script>

<microservice-landscape>
  <micro-service id="order" name="Order" note="Team Checkout">
    <rest-endpoint method="POST" path="/orders"></rest-endpoint>
  </micro-service>
  <micro-service id="payment" name="Payment"></micro-service>
  <micro-service id="inventory" name="Inventory"></micro-service>

  <kafka-topic name="order.created" from="order" to="payment inventory"></kafka-topic>
</microservice-landscape>
```

You describe what is connected; positions and lines are computed. Changing the HTML at runtime redraws the diagram.
A dot marks the producer, an arrowhead the consumer. Hover or Tab highlights the connections of a service or topic.

Optional: `lib/microservice-page.css` styles the page around the diagrams (font, margins, light and dark). The diagrams
themselves don't need it; their styles are in the script.

## Elements

| Element | Attribute | Meaning |
|---|---|---|
| `microservice-landscape` | `compact` | hide the REST endpoints |
| | `fit` | shrink to the available width (otherwise it scrolls) |
| `micro-service` | `id` | required, referenced by topics |
| | `name`, `note` | title and small line below it (team, technology, ...) |
| | `external` | dashed box for systems outside your landscape |
| | `col` | force a column, starting at 1 (otherwise computed) |
| `rest-endpoint` | `method`, `path` | |
| `kafka-topic` | `name` | |
| | `from`, `to` | producer and consumer ids, separated by spaces or commas |

Unknown ids in `from`/`to` are reported above the diagram. The order of the services in the HTML matters when there are
cycles: the service listed first ends up further left.

Colours and fonts are CSS custom properties, set on `microservice-landscape` or any ancestor: `--ml-kafka`, `--ml-box`, `--ml-border`,
`--ml-text`, `--ml-muted`, `--ml-background`, `--ml-font`, `--ml-mono`. Light and dark follow the page's `color-scheme`.

## Examples

- `examples/landscape-01-basic.html`: one topic with two consumers
- `examples/landscape-02-order-saga.html`: events flowing back, and a service consuming its own topic
- `examples/landscape-03-large-landscape.html`: 12 services and 9 topics, with toggles for `compact` and `fit`
- `examples/landscape-04-css-only-connectors.html`: the articles' technique, for comparison (Chrome/Edge)

## What the articles do, and what is used here

1. [Two Circles, One Arrow](https://blog.master.dev/two-circles-one-arrow-and-anchor-positioning/): an element is
   stretched between two others with `anchor()`. Four variants cover the possible directions; only one has a size at a time.
2. [Two Circles, One Connection](https://blog.master.dev/two-circles-one-connection-and-border-shape/): `border-shape`
   and `shape()` turn the border of that element into a curve.
3. [Creating Diagrams and Graphs](https://blog.master.dev/creating-diagrams-and-graphs-using-modern-css/): connections
   that stay on fixed sides, and conditional shapes with `if()`.

| Need | CSS-only technique | This component |
|---|---|---|
| Boxes with real HTML content | yes | yes |
| Connections declared by name | yes | yes |
| Boxes that are level with each other | line disappears | yes |
| Lines avoid other boxes | no | yes |
| One topic with many consumers | separate lines | one line that fans out |
| Positions computed | no | yes |
| Firefox | lines broken (tested with 158) | yes |
| Works without JavaScript | yes | no |

The author calls the technique an experiment that is not meant for production. The comparison page shows the two failures
that matter most here. So this component keeps the idea (HTML boxes, connections declared by name, lines that
follow the boxes) and draws the lines as SVG.

The layout puts services in columns and topics in the gaps between them. A line that has to cross a column
reserves a lane there, just as a box would, so it cannot run through a service.
