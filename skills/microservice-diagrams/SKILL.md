---
name: microservice-diagrams
description: Draws microservice diagrams as HTML pages from existing code. A whitebox shows the inside of one service (incoming ports, parts, outgoing ports), a landscape shows several services with their Kafka topics and REST calls. Use when the user wants a whitebox, landscape or architecture diagram of a Quarkus or TTA (Triptych architecture) project, or wants such a diagram updated after code changes.
---

# Microservice diagrams from code

Arguments: `$ARGUMENTS` (optional: whitebox or landscape, the projects, the output folder)

The diagrams are custom elements: the page says what is connected, the scripts compute the drawing. They live in the
**diagram repo**, two folders above the real location of this skill (it is usually linked):
`realpath "$(realpath <base directory of this skill>)/../.."`.

From the diagram repo, read before writing a page:

- `WHITEBOX.md` or `LANDSCAPE.md`: all elements and attributes
- one page in `examples/`: `whitebox-05-sections.html` or `landscape-05-rest-calls-and-whiteboxes.html`

A diagram is a claim about the code. Draw only what you found in code or configuration, and leave the changes uncommitted
for the user to review.

## 1. Choose the diagram

- One deployable service: **whitebox**.
- Several services: **landscape**, and a whitebox per service if the user wants them. Link them with `href`.
- Several build modules are still one service if they end up in one deployable.

Look at the output folder (default `docs/diagrams/`) for existing diagrams. Update those instead of adding new ones, and keep
their names and grouping.

## 2. Choose the technology reference

| Project | Read |
|---|---|
| Quarkus (`io.quarkus` in the build file) | [references/quarkus.md](references/quarkus.md) |
| also TTA: classes named `*Receiver`, `*Handler`, `*SPI`, or modules or packages `core`, `inbound…`, `outbound…` | additionally [references/tta.md](references/tta.md) |
| anything else | no reference yet: say so, and use the categories in step 3 with that framework's equivalents |

## 3. Take the inventory

List in a scratch file, each entry with `file:line`:

- **In**: HTTP endpoints, consumed topics, timers, other servers (gRPC, WebSocket, SOAP, …), cron jobs outside that call an endpoint
- **Out**: called services, produced topics, databases, other systems
- **Parts** (whitebox): the classes that do the work

Production code and configuration only. Stand-ins for outside systems (stubs, simulators, mocks) are not part of the
service: what they represent goes outside the border as a `system`, and their own endpoints and channels are not ports.

Done when every hit of the searches in the technology reference is either in the list or noted there as left out, with the
reason.

## 4. Trace the connections

Follow the calls from each incoming port to the outgoing ports by reading the code, including the ways that don't look
like calls: events within the application, and interfaces with their implementation. Injecting something is not using it:
draw a line for a call.

- The **entry class** (it receives the request, message or timer) is a part, also when it only passes the call on: port →
  entry class → the parts it calls. Only an overview leaves entry classes out, and says so on the page.
- Leave out other classes that only pass through or map data.
- Trace **per method**: record in the inventory which port reaches which method, and what that method calls, including through
  private helpers. In a detailed whitebox, a part whose lines arrive at or leave from more than one method gets a
  `part-section` per such method, named like the method; ports and `to` then name sections. That keeps it visible which
  endpoint goes where. A part with one such method stays plain, and so does an interface in front of
  an outgoing port.
- A method that calls another one of its own class gets the lines of both.
- For a landscape, match producer and consumer by topic name, and caller and endpoint by configured URL and path. A topic or
  call whose other side is not in the given projects gets an `external` service only if code, configuration or documentation
  names it. Otherwise report it.

Done when every port and part has its connections, or a noted reason for having none.

## 5. Choose the level of detail

Up to about 15 ports per side, draw every port. Above that, make two pages that link to each other: an **overview** and a
**detailed** whitebox.

For the overview, group ports that belong together and lead to the same parts: the endpoints of one page or resource, or
things that exist once per category (`{category}-deliveries` with the note "7 topics"). The connections of a group are the
union of its members' connections.

Something that nearly every part leads to (audit log, metrics, sometimes the database) hides the other lines. Leave it out
of an overview and say so on the page.

## 6. Write the pages

- Copy the diagram repo's `lib` folder next to the pages, replacing an older copy.
- Name the files `whitebox-<service>.html`, `whitebox-<service>-overview.html`, `landscape-<system>.html`.
- Use `microservice-page.css`, a heading, and one short paragraph on what the page shows. Below it, state what is **grouped**
  and what is **not drawn**.
- Order the elements by origin with an HTML comment per group (module, package or class), so the next update finds its place.
- Give an outside system one name, the same on the left and on the right and on all pages.
- `inbound-port type="page"` stands for a page with its fragments and form posts, also when they return JSON for templates.
  In a detailed whitebox each of these endpoints is an `inbound-rest` with `system="Browser"`.
- `note` is for what the name doesn't tell: interval, count, meaning.

## 7. Check

1. **Drawing**: take a screenshot and look at it, for example
   `google-chrome --headless --window-size=1800,1400 --screenshot=<scratch>/x.png file://<page>`. The scripts list mistakes
   above the diagram; there must be none. If the picture is hard to follow, go back to step 5.
2. **Content**: go through the inventory entry by entry. Each one is on the page, in a named group, or named under "not
   drawn". Then go the other way: each port, part, section and `to` on the page has its place in the code.

## 8. Report

Give the paths of the pages, what is grouped or left out, and everything uncertain: names you had to choose, connections
you could not prove, topics or calls without another side.
