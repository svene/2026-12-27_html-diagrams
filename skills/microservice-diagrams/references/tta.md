# Finding ports in a TTA project

TTA is the [Triptych architecture](https://github.com/svene/2026-12-06_tta), a hexagonal architecture in which the class name
gives the role. The names lead to the right classes; what they do is found as described in [quarkus.md](quarkus.md).

Projects differ in how far they follow TTA: older module names, one module with packages instead of Maven modules, no
scaffolder files. Go by the roles, and report where the code deviates only if it affects the diagram.

| Role | Place | In the whitebox |
|---|---|---|
| `*Receiver` | `inbound-<technology>` | its endpoints, topics or timers are inbound ports, the class is a `service-part` between them and the Handlers |
| `*Handler` | `core` | `service-part` |
| other class in `core` that does work through an SPI or for several Handlers | `core` | `service-part` |
| `*SPI` | `core` | `service-part` between the Handlers that call it and the ports of the Services that implement it |
| `*Service` | `outbound-<technology>` | outbound port, with the class as `note`; no box of its own |
| any class | `external-<direction>-<technology>` | stand-in for an outside system: only a `system` name |
| any class | `lib-<technology>`, `e2e-*` | not drawn |
| configuration | `app-server` | topics, URLs, datasources |

- A detailed whitebox thus reads port → Receiver → Handler → SPI → port. Receivers and Handlers with several methods have
  sections, SPIs have none. An overview leaves out Receivers and SPIs, and says
  so on the page.
- One Service class can implement several SPIs, and an SPI can have several Services, one per supplier for example. Follow
  each SPI to all its Services.
- **`*EventReceiver`, or a Receiver with `@Observes`**, receives an event from the core. If it calls a Handler, draw a line from
  the method that fires the event to the Handler method it calls; this Receiver has no port, so it gets no box. If it only signals open
  pages, draw the class that sends the signals as a part behind the SSE port and say on the page that events feed it.
- **A Receiver with `@Scheduled`** is a timer port.
- **`external-*`** runs in the same process in development, so its endpoints, channels and timers appear in the same searches and
  in the same `application.properties`. The module of the class decides. `external-inbound-*` plays a system that calls the
  application, `external-outbound-*` one that is called; one system can do both and still has one name.
- **Hono**: with a Front server the browser talks to that server, so the page ports have `system="Front server"`. A Render
  server is an outbound port, `type="HTTP" system="Render server"`. Both are separate processes and stay outside the
  border. Templates that run in the browser, or in Quarkus with Jablona, are not drawn.
- Module names make good comments for the groups of elements on the page.
