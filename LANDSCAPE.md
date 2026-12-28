# Microservice landscape diagrams in HTML

Part of the [microservice diagrams](README.md). For the inside of a single microservice, see [WHITEBOX.md](WHITEBOX.md).

Custom elements for drawing microservices, their REST endpoints, and the Kafka topics and REST calls that connect them.

```html
<script src="lib/microservice-landscape.js" defer></script>

<microservice-landscape>
  <micro-service id="order" name="Order" note="Team Checkout">
    <rest-endpoint method="POST" path="/orders"></rest-endpoint>
  </micro-service>
  <micro-service id="payment" name="Payment" href="payment-whitebox.html"></micro-service>
  <micro-service id="inventory" name="Inventory"></micro-service>

  <kafka-topic name="order.created" from="order" to="payment inventory"></kafka-topic>
  <rest-call method="GET" path="/orders/{id}" from="payment" to="order"></rest-call>
</microservice-landscape>
```

You describe what is connected; positions and lines are computed. Changing the HTML at runtime redraws the diagram.
Kafka topics have solid lines: a dot marks the producer, an arrowhead the consumer. REST calls have dashed lines: a dot
marks the caller, an arrowhead the called service. Hover or Tab highlights the connections of a service, topic or call.

## Elements

| Element | Attribute | Meaning |
|---|---|---|
| `microservice-landscape` | `compact` | hide the REST endpoints |
| | `fit` | shrink to the available width (otherwise it scrolls) |
| `micro-service` | `id` | required, referenced by topics and calls |
| | `name`, `note` | title and small line below it (team, technology, ...) |
| | `href` | page that a click on the service opens, usually its [whitebox](WHITEBOX.md) |
| | `external` | dashed box for systems outside your landscape |
| | `col` | force a column, starting at 1 (otherwise computed) |
| `rest-endpoint` | `method`, `path` | |
| `kafka-topic` | `name` | |
| | `from`, `to` | producer and consumer ids, separated by spaces or commas |
| `rest-call` | `method`, `path` | the label; without both it says "REST" |
| | `from`, `to` | caller and called service, both required; several ids as for topics |

Each `rest-call` takes a label's worth of space. For several calls between the same two services, one call with a common
path (`path="/orders"`) keeps the diagram small. The called endpoint doesn't have to be listed as a `rest-endpoint`.

`href` can also point to a whitebox on the same page: give the `microservice-whitebox` an id and use `href="#that-id"`.

Unknown ids in `from`/`to` are reported above the diagram. The order of the services in the HTML matters when there are
cycles: the service listed first ends up further left.

Colours and fonts are CSS custom properties, set on `microservice-landscape` or any ancestor: `--ml-kafka`, `--ml-rest`,
`--ml-box`, `--ml-border`, `--ml-text`, `--ml-muted`, `--ml-background`, `--ml-font`, `--ml-mono`. Light and dark follow the page's
`color-scheme`.

## Examples

- `examples/landscape-01-basic.html`: one topic with two consumers
- `examples/landscape-02-order-saga.html`: events flowing back, and a service consuming its own topic
- `examples/landscape-03-large-landscape.html`: 12 services, 9 topics and 3 REST calls, with toggles for `compact` and `fit`
- `examples/landscape-04-css-only-connectors.html`: the articles' technique, for comparison (Chrome/Edge)
- `examples/landscape-05-rest-calls-and-whiteboxes.html`: REST calls, and services that open their whitebox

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

The layout puts services in columns, and topics and REST calls in the gaps between them. A line that has to cross a column
reserves a lane there, just as a box would, so it cannot run through a service.

How the layout works inside, and what to watch when changing it, is in [NOTES.md](NOTES.md).
