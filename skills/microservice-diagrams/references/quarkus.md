# Finding ports in a Quarkus project

Search main sources and `src/main/resources` of all modules, also `application.yaml` and generated sources that the build
adds (OpenAPI interfaces carry the `@Path`). Leave out `target/` and `src/test`.

## In

| Search for | Element |
|---|---|
| `@Path` with `@GET`, `@POST`, …; `@Route` | `inbound-rest`, or grouped as `inbound-port type="page"` |
| endpoint producing `SERVER_SENT_EVENTS` | `inbound-port type="SSE"` |
| `@Incoming`; `@Channel` on a `Multi` or `Publisher` | `inbound-kafka`, see [Channels](#channels) |
| `@Scheduled`, `Scheduler`, Quartz jobs | `inbound-port type="timer"`, the interval as `note` |
| `StartupEvent`, `@Startup`, `QuarkusApplication` | `inbound-port type="startup"` if it starts business work; migrations and technical setup are left out |
| `@WebSocket`, `@ServerEndpoint` | `inbound-port type="WebSocket"` |
| `@GrpcService`, `@GraphQLApi`, `quarkus.cxf.endpoint.*` | `inbound-port` with that type. `@WebService` alone can also be the interface of a client |
| Kubernetes `CronJob` manifests, scheduler configuration that calls a URL of the service | `cron-job` leading to that `inbound-rest` |

- The full path is `quarkus.http.root-path` + `quarkus.rest.path` or `@ApplicationPath` + class `@Path` + method `@Path`. The
  annotations may be on an interface, and a method without `@GET` etc. is a sub-resource.
- Static files (`META-INF/resources`) are named under "not drawn", or are part of the page they belong to.
- Health, metrics, OpenAPI and dev endpoints are left out.

## Out

| Search for | Element |
|---|---|
| `@RegisterRestClient`, `RestClientBuilder` | `outbound-rest`; the system from `configKey` and `quarkus.rest-client.<key>.url` |
| `HttpClient`, `WebClient` | `outbound-rest` |
| `@Outgoing`; `@Channel` on an `Emitter` or `MutinyEmitter` | `outbound-kafka`, see [Channels](#channels) |
| `quarkus.datasource.*`, `PanacheEntity`, `PanacheRepository`, `EntityManager`, `DataSource` | one `outbound-port type="SQL"` per datasource, its tables or aggregates as `name`, the product as `system` |
| `quarkus.mongodb.*`, `quarkus.redis.*`, S3, `Mailer`, `@GrpcClient`, `@CXFClient` | `outbound-port` with that type |

The dependencies in the build files are a cross-check: each extension for messaging, a client or a database should have led
to a port.

## Channels

`@Incoming("x")` names a **channel**, not a topic.

- The topic is `mp.messaging.incoming.x.topic` or `mp.messaging.outgoing.x.topic` (also `topics`, `pattern`). Without it the
  topic is named like the channel.
- A channel with both ends in the application and no connector is in-memory: an internal connection, not a port.
- `connector` decides whether it is Kafka. For AMQP, RabbitMQ or others use `inbound-port` or `outbound-port` with that type.
- Use the values that apply in production: `%dev.` and `%test.` entries don't count, `%prod.` entries win.
- If a topic name comes from an environment variable, use the default; without one, look in the deployment files.
- A configured channel that no production class uses is not a port: it belongs to a test or a stand-in, or is left over.
- `failure-strategy=dead-letter-queue` produces a further topic: `dead-letter-queue.topic`, or by default
  `dead-letter-topic-x`. A custom strategy can do the same; a configured `dead-letter-queue.topic` is the sign. Draw it,
  or name it under "not drawn" if every topic has one.
- Topics can also be used without channels: Kafka Streams (`StreamsBuilder.stream`, `.to`), `KafkaConsumer`,
  `KafkaProducer`, `@KafkaClientService`.

## Connections within the application

- CDI events: `Event<T>.fire` or `fireAsync` leads to every method with `@Observes T` or `@ObservesAsync T`, also for
  supertypes of `T`. If `fire` appears only in a wrapper class, the callers of the wrapper are the senders. Read the
  observer too: what it calls is where the line ends.
- Event bus: `EventBus.send`, `publish`, `request` leads to `@ConsumeEvent` with the same address.
- An endpoint that streams a topic (SSE or WebSocket returning a `@Channel` `Multi`): both the topic and the endpoint are
  incoming ports and lead to the class that joins them.
- Programmatic lookup (`Instance<T>`, `@All List<T>`) can lead to every implementation of `T`.

## Parts

- The entry classes: resources, consumers, classes with `@Scheduled` or a startup observer.
- The `@ApplicationScoped` classes that contain the business logic.
- Repositories and clients are the outgoing ports' own code and get no box, unless business logic is in them. Mappers get
  none. What the framework does for a channel (dead-letter topic, schema registry) leads from the port, not from the class.
