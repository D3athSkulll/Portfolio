---
title: 1. The roadmap
---

*Video: [Roadmap for backend from first principles](https://www.youtube.com/watch?v=0Rwb4Xmlcwc) (31 min)*

Backend engineering is much wider than building a set of CRUD APIs. The way the series frames it, it is about building **reliable, scalable, fault-tolerant and maintainable** codebases, and efficient systems.

## The problem with learning it the usual way

There are endless resources, so what do you learn first, what do you prioritise, and how do all the pieces fit together? Most of us start with a narrow slice from a college course, a bootcamp or a short course, then fill the gaps over several years by trial and error and with help from other developers. The video's author did the same: reading books and studying hundreds of open source codebases to see how the industry builds things. It was very time-consuming.

There is a second problem. We usually learn backend *through* a language or framework: Express, Spring Boot, Ruby on Rails. Every problem then gets seen through that ecosystem's lens, and the lens has blind spots.

Say you have written Rails for years and your company moves to Go for performance. How much of what you know comes with you? Only as much as you understood about the system underneath.

<div class="prose-diagram">
<img src="./images/01-lens.svg" alt="My analogy: framework knowledge is left behind when you switch language, system knowledge moves with you" />
</div>

So the series is a list of **foundational concepts**, drawn from books and open source codebases. What follows is the whole map. Don't try to absorb it now: each item gets its own treatment later.

<div class="prose-diagram">
<img src="./images/01-roadmap.svg" alt="From the video: the list of topics, grouped by what they deal with" />
</div>

*The video draws this as one numbered list. The grouping into columns is mine.*

## A high-level understanding

How a request leaves a browser, hops across the network and through firewalls over the internet, is routed to a server on a remote AWS machine, how that server responds, and what the response looks like. The goal is a vivid picture of how systems communicate.

## HTTP

The role it plays, how communication is established, and what raw HTTP messages look like.

- **Headers** and their roles: request, representation, general and security headers.
- **Methods** (GET, POST, PUT, DELETE and the rest): when to use each, their semantics and the principles behind them.
- **CORS**: how it works, how a *simple* request differs from a *preflight* request, and what a preflight looks like from browser to server and back.
- **Responses**: their structure, the status codes, when to return which, and the most common ones.
- **HTTP caching** techniques, such as ETags and `max-age`.
- **HTTP/1.1 vs HTTP/2 vs HTTP/3**, content negotiation through headers, persistent connections.
- **Compression**: gzip, deflate and br, and which is commonly used.
- **Security**: SSL, TLS and HTTPS.

## Routing

How routing maps URLs to server-side logic, and how it connects to HTTP methods.

- Components of a route: path parameters and query parameters.
- Types: static, dynamic, nested, hierarchical, catch-all (wildcard) and regular-expression routes.
- API versioning, the different techniques for it, and the industry's best practices for **deprecating** a version.
- **Route grouping**, and how it helps with versioning, permissions and shared middleware.
- Securing routes and optimising route matching performance.

## Serialization and deserialization

Before sending data over the network, the server translates it into an agreed format. Data received from a client is translated back into the server language's own native format. This is what gives **interoperability**.

- **Text formats** (JSON, XML) and **binary formats** (Protobuf): the performance differences, and when to use which. Text is easy to inspect when debugging; binary is faster.
- How different programming languages implement it.
- **JSON** in depth: strings, numbers, booleans, arrays and objects; nested objects and collections; deserializing into native structures such as Python dictionaries, Go structs and JavaScript objects.
- Common errors: missing or extra fields, null values, date serialization and time zones.
- **Custom serialization** before data goes into JSON.
- Error handling: invalid data, data conversion errors, unknown fields.
- Security: injection attacks, validating *before* deserializing, and checking payloads against a **JSON schema** before processing.
- Performance: compressing serialized data, dropping unnecessary fields, and text vs binary speed against readability.

## Authentication and authorization

Why we need them, and the kinds: stateful, stateless, basic and bearer token authentication.

- Sessions, JWTs and cookies.
- A deep dive on **OAuth** and **OpenID Connect**.
- API keys and multi-factor authentication.
- Salting, hashing and the other cryptographic techniques involved.
- **ABAC**, **RBAC** and **ReBAC**.

Security practice:

- Securing cookies; preventing CSRF, XSS and man-in-the-middle attacks.
- **Audit logging**: recording authentication and authorization events for later audit.
- Monitoring failed logins, **privilege escalation** and access to sensitive resources.
- **Obfuscating error messages** so details don't leak to attackers, with consistent responses across failure modes such as rate limiting and account lockout.
- Avoiding **timing attacks**.

> [!WARNING]
> Both messages and timing leak. Checking a password means hashing, which takes time, so a wrong password can answer measurably slower than an unknown username. An attacker can use that gap to guess which accounts exist. The difference is tiny and hard to exploit, but we don't want to leave any hole open.

## Validation and transformation

| Kind of validation | Question it answers | Example |
|---|---|---|
| Syntactic | Is it shaped right? | valid email, phone number or date format |
| Semantic | Does it make sense? | date of birth not in the future, age between 1 and 120 |
| Type | Is it the right type? | string, integer, array, object |
| Relationship | Do fields agree? | password equals confirm password |
| Conditional | Is it needed here? | partner name only if `married` is true |
| Chained | Several steps in order | lowercase, remove special characters, then check length |

**Transformations** change the data before it reaches your handler.

- **Type casting.** Query and path parameters always arrive as **strings**, so an `id` has to be converted to a number in the validation pipeline.
- **Date formats.** The frontend may send one format while you expect another, or a timestamp.
- **Normalisation.** Lowercase an email, trim whitespace, add a country code to a phone number.
- **Sanitisation.** Clean user input to prevent attacks such as SQL injection.

**Client side and server side.** Client-side validation improves the experience with instant feedback. Server-side validation is still essential: it is the true security check, because the server is the gateway to your business logic. Keep the two consistent.

**Errors.** Send meaningful messages so users can fix things, and aggregate all validation errors into one response. Obfuscate where needed ("invalid credentials", not "invalid password"). Handle failed transformations, such as invalid JSON or a bad date, gracefully.

**Performance.** Fail fast by returning early, and avoid redundant checks.

## Middlewares

What a middleware is, when to use one, and its role in the request cycle: some run **before the request** is handled, some **after the response**.

- **Chaining**: they execute in sequence, each passing control to the next with `next`, until the request reaches its final handler.
- **Exiting early**: a middleware can short-circuit the pipeline, for instance to answer a 404.
- **Order matters**: log the request, then check authentication, then validate, then handle the route, then handle errors.
- Keep them lightweight and efficient; order affects both performance and security.

Common ones:

| Middleware | Does |
|---|---|
| Security headers | adds `X-Content-Type-Options`, `Strict-Transport-Security`, `Content-Security-Policy` |
| CORS | adds the right headers to every request and response |
| CSRF protection, rate limiting | block abuse |
| Authentication | reuses route-protection logic across the app |
| Logging and monitoring | request logs and structured logs, for observability and production debugging |
| Error handling | catches and formats application errors into consistent API responses |
| Compression | shrinks response bodies |
| Body parsing | parses JSON, URL-encoded forms and multipart file uploads |

## Request context

Metadata passed through middlewares, controllers and services: **request-scoped state**, valid only for that request. It lets layers share data without being coupled.

It typically holds:

- **Request metadata**: method, URL, headers, query parameters, body.
- **Session and user information**: the auth middleware fetches the user and injects it for the rest of the request.
- **Tracing and logging**: unique request IDs or trace IDs.
- **Request-specific data** added along the way: cached values, permission checks.

Uses include authentication, rate limiting, tracing and logging, and it is closely tied to middlewares. It also covers **timeouts** (request and custom) and **cancellation signals**.

Good practice: keep it lightweight to limit memory overhead, clean it up when the request ends to avoid leaks, and don't couple components through it or lean on it too heavily for passing data.

<div class="prose-diagram">
<img src="./images/01-wristband.svg" alt="My analogy: request context is like a hospital wristband that every department reads and adds to" />
</div>

## Handlers, controllers and services

The **MVC** pattern and what each part is responsible for, reducing code with middleware, centralised error handling in handlers, and consistent success and error formats.

## CRUD

How create, read, update and delete map to HTTP methods, and the common APIs for each.

| Operation | Method | Typical statuses |
|---|---|---|
| create or submit | `POST` | `201 Created`, `400 Bad Request` |
| fetch a list or one resource | `GET` | `200 OK` |
| update | `PUT`, `PATCH` | `200 OK` |
| remove | `DELETE` | `204 No Content` |

*The statuses for the last three rows are my addition.*

Also pagination, search, sorting and filtering, with best practices: strict validation, consistent response format, limiting payloads, **redacting sensitive fields**, error handling, authentication and authorization.

## REST best practices

The RESTful architecture: designing APIs around **resources**, sticking to HTTP semantics, filtering and pagination, and versioning (URI, header, query string, media type). Designing with the OpenAPI spec in mind, content negotiation, catching exceptions and returning meaningful messages, client-side caching with ETags, and optimising large requests and responses.

## Databases

- Relational vs non-relational, and when to use which.
- Theory such as **ACID** and the **CAP theorem**.
- Basic querying and joins; schema design and indexing.
- Optimisation: query optimisation, caching, connection pooling.
- Data integrity: constraints, validations, transactions, concurrency.
- How **ORMs** work and their trade-offs.
- **Migrations**.

## Business logic layer (BLL)

A request cycle has three layers. Validation, routing, middlewares, handlers and controllers are the **presentation layer**, because they deal with the user's data coming in and going out.

<div class="prose-diagram">
<img src="./images/01-layers.svg" alt="From the video: presentation, business logic and data access layers" />
</div>

- Design principles: separation of concerns, single responsibility, open/closed, dependency inversion.
- Components: **services**, **domain models** for core entities such as a `User` or an `Order`, business rules and business validation logic.
- Service layer design, handling errors properly, and **propagating them up** from services to the presentation layer.

## Caching

Why we need it and how it differs from database persistence.

- **Types**: memory, browser and database caching; client side and server side.
- **Strategies**: cache-aside, write-through, write-behind (write-back), read-through.
- **Eviction**: LRU, LFU, TTL, FIFO.
- **Invalidation**: manual, time-to-live, or event-based.
- **Levels**: L1 is small, fast, in memory, for frequently used data; L2 is larger and slower, distributed over the network. **Hierarchical caching** combines them.
- **For web apps**: caching static assets, and API responses via headers.
- **With databases**: storing the results of heavy joins in Redis, and watching the **hit and miss ratio**.

## Transactional emails

Their use cases and anatomy (subject, preheader, header, main content, call to action, footer), and personalising them with dynamic parameters.

## Task queuing and scheduling

**Queuing** suits sending emails, processing images, third-party integrations such as payments and webhooks, and offloading heavy batch work. Suppose a user clicks "clear all my data". That means many queries across many tables, so rather than block the request you respond immediately and push a background job onto the queue.

**Scheduling** suits database backups, recurring notifications and reminders, data synchronisation, and maintenance such as clearing logs or caches.

- Components: producer, queue, consumer, broker, backend.
- **Task dependencies**: chains and parent-child relationships.
- **Task groups**: run many at once and wait for all.
- Error handling and retries, **prioritisation** (payments before notifications) and rate limiting.

## Elasticsearch

Why it exists and how it works: **inverted index**, term frequency and inverse document frequency, segments and shards.

- Uses: type-ahead, log analytics, social media search, full-text search over profiles, posts and comments.
- Creating and managing indexes; basic, full-text and relevance-scored search.
- Tuning: `text` vs `keyword` fields, analyzers, boosting, pagination.
- Advanced: filtering, aggregation, fuzzy search. Then Kibana.
- Practices: define field mappings explicitly, optimise the number of shards, index in batches, avoid wildcards.

## Error handling

- Types: syntax, runtime and logical errors.
- Strategies: fail safe or fail fast, graceful degradation, prevention.
- Practices: catch early, don't swallow errors, custom error types, fail gracefully, log with stack traces.
- Global error handlers; friendly, actionable messages for user-facing errors.
- Monitoring and logging with tools such as **Sentry** or the **ELK stack**, with email and Slack alerts.

## Config management

It decouples environment-specific settings from application logic.

- Uses: separate environments, keeping secrets safe (API keys, database passwords, private certificates), switching features on and off without changing code.
- Kinds: **static** (database credentials, API endpoints), **dynamic** (feature flags, rate limits) and **sensitive** (credentials, tokens, secrets).
- Sources: `.env`, JSON or YAML files, and how environment variables, command-line flags and static files differ.

## Logging, monitoring and observability

- How logging, tracing, monitoring and observability differ.
- **Kinds of logs**: system, application, access, security.
- **Levels**: debug, info, warn, error, fatal.
- Structured vs unstructured; centralised logging, rotation and retention, meaningful context, and never logging passwords or API keys.
- **Monitoring**: infrastructure, application performance and uptime, with tools such as Prometheus and Grafana. Set thresholds, and avoid **alert fatigue** by alerting only on things that are meaningful and actionable.
- Observability's three pillars: **logs, metrics, traces**, and the security and compliance side of managing logs.

## Graceful shutdown

Needed on server restarts, scaling in cloud environments, in microservices and with long-running jobs. It works through **signal handling** (SIGTERM, SIGINT, SIGKILL): capture the signal, stop accepting new requests, finish those in flight, close external resources such as database connections and open files, then terminate.

*SIGKILL cannot be caught, so there is no tidying up after it.*

## Security

- Attacks: SQL and NoSQL injection, XSS, CSRF, broken authentication, insecure deserialization.
- Principles: least privilege, defence in depth, fail-secure defaults, separation of duties, security by design.
- Also input validation and sanitisation, rate limits, Content Security Policy, CORS, `SameSite` cookies and monitoring security events.

## Scaling and performance

- Metrics: response time, resource utilisation, finding bottlenecks.
- **Database**: avoid N+1 queries, use joins properly, lazy load where apt, index columns you read often (foreign keys, search fields).
- Batch processing to reduce database load.
- Memory leaks: close file handles and database connections, clean up after long processes.
- Smaller payloads and compression to cut network overhead.
- Performance testing and profiling.
- Write clear, maintainable code first, without premature optimisation, and keep it modular so parts can be optimised alone.
- Degrade gracefully when a resource under load is unavailable.
- Offload non-critical work, such as emails or logging, to background queues.

## Concurrency and parallelism

The difference between them: concurrency helps **IO-bound** work, parallelism helps **CPU-bound** work.

## Object storage and large files

Object storage such as AWS S3, handling large files with chunking and streaming, and multipart uploads.

## Real-time backend systems

WebSockets, server-sent events and pub/sub architecture.

## Testing and code quality

- Unit, integration, end-to-end, functional, regression, performance, load, stress, user acceptance and security testing.
- **TDD**, and automating tests in CI/CD.
- Linting and formatting tools.
- Quality measures: **cyclomatic complexity** (the number of possible paths through a function) and the **maintainability index** (from complexity, lines of code and other factors).

## Twelve-Factor App

A set of principles the video calls very interesting.

## OpenAPI

Why the standard exists: documentation, automation and an ecosystem (Swagger, code generation, Postman).

- The history from Swagger to OpenAPI and the versions in use, including 3.0 and 3.1.
- Document structure: metadata, paths, request and response definitions, parameters, schemas, components, security definitions.
- Tools: Swagger UI, code generation, Postman. Best practice: avoid duplication and stick to the standard.
- **API-first development**: write the spec, then build the API.

## Webhooks

For notifications and third-party integrations. With an API the client has to **poll**; with a webhook the server **pushes** when something happens.

- Components: the webhook URL, event triggers, payload, HTTP method, response handling.
- Practices: verify signatures, use HTTPS, respond quickly, retry, log.
- Testing with **ngrok**.
- Real examples: Stripe payments, GitHub, Slack, Discord, Twilio.

## DevOps for backend engineers

- Continuous integration, delivery and deployment.
- Infrastructure as code, config management, version control.
- Containers with Docker, orchestration with Kubernetes, CI/CD pipelines.
- Horizontal and vertical scaling.
- Deployment strategies such as **blue-green** and **rolling**.

That is the whole territory, to be covered over the next 30 or 40 videos. Next: how the series intends to walk it.
