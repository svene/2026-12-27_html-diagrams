# Microservice whitebox diagrams in HTML

For several microservices and the topics between them, see [README.md](README.md).

Custom elements for drawing the inside of one microservice: incoming ports on its left edge, outgoing ports on its
right edge, and the parts between them that carry the data from one side to the other.
One file (`lib/microservice-whitebox.js`), no dependencies, no build step. It is independent of `lib/microservice-landscape.js`; both
can be used on the same page.

```html
<script src="lib/microservice-whitebox.js" defer></script>

<microservice-whitebox name="Payment" note="Team Finance">
  <inbound-rest method="POST" path="/refunds" to="refunds"></inbound-rest>
  <inbound-kafka topic="order.created" to="payments"></inbound-kafka>

  <service-part id="refunds" name="RefundService" to="db"></service-part>
  <service-part id="payments" name="PaymentService" to="db completed"></service-part>

  <outbound-port id="db" type="SQL" name="payments" system="PostgreSQL"></outbound-port>
  <outbound-kafka id="completed" topic="payment.completed"></outbound-kafka>
</microservice-whitebox>
```

You describe what leads where with `to`; positions and lines are computed. Changing the HTML at runtime redraws the
diagram. Hover or Tab highlights everything that leads to a box and everything it leads to.

Optional: `lib/microservice-page.css` styles the page around the diagrams (font, margins, light and dark). The diagrams
themselves don't need it; their styles are in the script.

## Elements

| Element | Attribute | Meaning |
|---|---|---|
| `microservice-whitebox` | `name`, `note` | title and small line below it |
| | `fit` | shrink to the available width (otherwise it scrolls) |
| `inbound-rest`, `outbound-rest` | `method`, `path` | |
| | `system` | optional: caller or called service, drawn outside |
| `inbound-kafka`, `outbound-kafka` | `topic` | required, drawn outside |
| `inbound-port`, `outbound-port` | `type`, `name` | anything else: database, timer, S3, gRPC, ... |
| | `system` | optional, drawn outside |
| `service-part` | `name` | a box inside the microservice |
| `cron-job` | `name`, `schedule` | a scheduled job outside that calls the microservice |
| | `to` | ids of the inbound ports it calls |
| all ports and parts | `note` | small extra text |
| | `id` | needed wherever a `to` refers to it |
| inbound ports and parts | `to` | ids of parts and outbound ports, separated by spaces or commas |

- A cron job outside the service calls an inbound port by its id. For a timer inside the service, use
  `<inbound-port type="timer" ...>` instead:

  ```html
  <cron-job name="nightly-cleanup" schedule="0 2 * * *" to="cleanup"></cron-job>
  <inbound-rest id="cleanup" method="POST" path="/jobs/cleanup" to="service"></inbound-rest>
  ```
- Ids are looked up within their own diagram.
- Ports on the same side with the same `topic` or `system` share one box outside.
- Mistakes (unknown ids, unconnected ports, a missing topic, ...) are listed above the diagram.
- Parts may form cycles; the line that closes the cycle runs backwards.

Colours and fonts are CSS custom properties, set on `microservice-whitebox` or any ancestor: `--mw-kafka`, `--mw-line`,
`--mw-box`, `--mw-part`, `--mw-border`, `--mw-text`, `--mw-muted`, `--mw-background`, `--mw-font`, `--mw-mono`.
Light and dark follow the page's `color-scheme`.

## Examples

- `examples/whitebox-01-basic.html`: REST and Kafka in, database and Kafka out
- `examples/whitebox-02-order.html`: shared systems outside, and a part that starts by itself
- `examples/whitebox-03-event-processor.html`: Kafka only, with a retry loop and a dead-letter topic
- `examples/whitebox-04-large.html`: 13 parts and 16 ports, cron jobs that call REST endpoints, with `fit`

## Notes for extending

- The layout started as a copy of the one in `lib/microservice-landscape.js` (see `NOTES.md`). A fix in one may be needed in the other.
- What differs: fixed outer columns for topics, systems and ports; the border runs through the middle of the port columns.
- Run `node test/whitebox-layout-fuzz.mjs` after every layout change. It finds the layout code through the
  `const PORT_SPACING` line and the "Elements" divider comment, so keep those two.
- New attributes must be added to `attributeFilter` in `connectedCallback`, or live edits won't redraw.
- Tested in Chrome and Firefox. Safari is untested.
