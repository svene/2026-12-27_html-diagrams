# Microservice whitebox diagrams in HTML

Part of the [microservice diagrams](README.md). For several microservices and the topics between them, see
[LANDSCAPE.md](LANDSCAPE.md).

Custom elements for drawing the inside of one microservice: incoming ports on its left edge, outgoing ports on its
right edge, and the parts between them that carry the data from one side to the other.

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
| `part-section` | `name` | a row inside a `service-part`, for example a method, with lines of its own |
| `cron-job` | `name`, `schedule` | a scheduled job outside that calls the microservice |
| | `to` | ids of the inbound ports it calls |
| all ports, parts and sections | `note` | small extra text |
| | `id` | needed wherever a `to` refers to it |
| inbound ports, parts and sections | `to` | ids of parts, sections and outbound ports, separated by spaces or commas |

- A cron job outside the service calls an inbound port by its id. For a timer inside the service, use
  `<inbound-port type="timer" ...>` instead:

  ```html
  <cron-job name="nightly-cleanup" schedule="0 2 * * *" to="cleanup"></cron-job>
  <inbound-rest id="cleanup" method="POST" path="/jobs/cleanup" to="service"></inbound-rest>
  ```
- Sections show which way through a part belongs together: which endpoint reaches which method, and what that method
  calls. They are drawn in the order of the HTML:

  ```html
  <inbound-rest method="POST" path="/orders" to="receive-create"></inbound-rest>
  <service-part name="OrderReceiver">
    <part-section id="receive-create" name="create" to="handler"></part-section>
    <part-section id="receive-cancel" name="cancel" to="handler"></part-section>
  </service-part>
  ```

  Hovering a section follows only its own lines, hovering the title of the part follows all sections. A line from or to
  the part itself ends at the title and counts for all of its sections.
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
- `examples/whitebox-05-sections.html`: parts with a section per method

How the layout works inside, and what to watch when changing it, is in [NOTES.md](NOTES.md).
