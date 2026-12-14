---
title: 18. Logging, monitoring and observability
---

*Video: [18. Logging, Monitoring and Observability](https://www.youtube.com/watch?v=5PEuwgLOQQM) (40 min)*

## A spectrum, not a checklist

Each of the three words deserves its own video. There are no fixed rules either: these are **practices**, which companies and individuals implement **along a spectrum**. No company can say it follows all the good logging, monitoring and observability practices. Knowing that up front stops the vocabulary and the tooling from feeling intimidating.

The series normally avoids code. This video breaks that rule, because these practices are so closely tied to code that they make little sense without it.

### Why we need them

Today's back ends are **distributed**: many servers, many regions, users all over the world. We need practices, tools and methods to **keep track of what is happening** across all our services and infrastructure.

## The three words

### Logging

**Recording the important events** of the application: every important, suspicious or security-related event, each with **metadata** such as the user ID that triggered the request, the latency and the function involved. A user logs in, a query runs, something fails: log it with a timestamp, the user ID and whatever context you will need to debug it.

Think of logs as a **journal or diary** your back end keeps, so that when the time comes you know what happened, when, and why.

### Monitoring

Exactly what it sounds like: **keeping watch** on the state of the application and its parts. The server's CPU and memory, requests per second right now, how many database connections are open in the pool.

The data is near real time, not instant. There is usually a delay of **10 to 15 seconds**, because pushing data every millisecond would overwhelm the monitoring system itself. Monitoring checks health and performance continuously, tracks **patterns over time** and gives you aggregates.

### Observability

A system is **observable** if you can work out its **internal state** by looking at its **external outputs**. It rests on three **pillars**, and a system is only called observable when all three are in place:

<div class="prose-diagram"><img src="./images/18-pillars.svg" alt="From the video: observability rests on three pillars, logs for what happened, metrics for patterns and trends, and traces for how components interacted" /></div>

- **Logs**: *what* happened.
- **Metrics**: *patterns and trends*, as actual numbers: requests processed, requests failed, to-dos created, to-do creations failed, over the last 30 minutes or an hour or historically. You decide in advance, in code and in the tool, which metrics you care about.
- **Traces**: think of them as **transactions**. A trace follows one request from where it originated (a front end, a load balancer or your back end) through every component it touches: handler, service, validation, repository, database. It shows **component interactions**.

### What observability adds over monitoring

A decade ago, catching problems at the infrastructure level mostly meant monitoring. Monitoring tells you **that** there is a problem: you set up alerts, for instance in Grafana, and you get told. That is about it. Observability tells you that something is wrong **and exactly what**, provided you have implemented logs, metrics and traces.

<div class="prose-diagram"><img src="./images/18-doctor.svg" alt="My analogy: monitoring is a fever alarm that says something is wrong; observability is the doctor's chart, test results and scan that show what and where" /></div>

## A debugging workflow

This is the payoff of having all three. Say you have set an alert on your error rate:

1. A message arrives in **Slack**, sent by a webhook: the error rate of your API has crossed 80%.
2. Go to **metrics**: you confirm errors are up.
3. From the metric, jump to the **logs** behind it: the failed requests.
4. From one log line, say a `500`, open its **trace**: the request started in this function, moved to that one, and **failed at this point**.

<div class="prose-diagram"><img src="./images/18-workflow.svg" alt="From the video: an alert leads to metrics, metrics lead to the related logs, and a log leads to its trace, which shows where the request failed" /></div>

> [!NOTE]
> Two adjustments of mine. The video counts any status other than `200` as a failed request; in practice `201`, `204` and `304` are successes, and error rates usually count `4xx` and `5xx` separately, since a wrong password is not your outage. And 80% is an illustration: a real alert would fire far earlier, at a few percent of `5xx` responses.

## Logging in practice

### Levels

| Level | Use it for | Example |
| --- | --- | --- |
| `debug` | detail for troubleshooting during development; usually **off in production** | what a function received |
| `info` | normal operations, business events, successes | "to-do created" |
| `warn` | not a success, not serious enough to be an error | a user typed the wrong password, which is not our fault |
| `error` | things that failed: validation errors, a failed database query | the most common reason we log at all |
| `fatal` | very serious; the application is **shutting down** | it cannot reach something it cannot work without |

> [!NOTE]
> Logging at `fatal` records the event and, in many libraries, exits the process. The **restart** comes from whatever supervises it, such as Kubernetes or systemd.

### Structured and unstructured logs

**Unstructured** logs are plain text, written for people. In development you want them readable and coloured, so problems are easy to spot.

**Structured** logs have named fields, almost always **JSON**. In production the logs are parsed by tools, an **ELK** stack or Grafana's **Loki** with Promtail. Pulling a user ID or request ID out of a line of prose is slow and error-prone; from JSON it is trivial. Reading JSON by eye is harder, which is why development uses text.

My addition, the same event both ways:

```text
10:42:07 ERR failed to create todo  user=u_81 request=7f3a error="duplicate title"
```

```json
{"time":"2026-12-14T10:42:07Z","level":"error","msg":"failed to create todo","user_id":"u_81","request_id":"7f3a","error":"duplicate title"}
```

> [!NOTE]
> Promtail has since reached end of life; Grafana's collector for new setups is **Alloy**. The idea is the same: something ships your logs to where they can be searched.

> [!WARNING]
> My addition: never log passwords, tokens, session IDs, card numbers or whole request bodies. The demo attaches the user's **email** to traces, which is personal data that then lives in a third-party service. Prefer IDs.

## Instrumentation and OpenTelemetry

Two terms you will hear constantly.

- **Instrumentation** is the practice of **measuring** attributes of your functions: adding the code that produces logs, metrics and traces. It is what makes a system observable.
- **OpenTelemetry** is an open **standard** with an ecosystem of APIs, SDKs, tools and best practices for instrumenting applications, in every major language. Even when you send data to a proprietary product, going through an OpenTelemetry collector gives you more control over how you instrument.

## The demo: a Go to-do API with New Relic

### Choosing tools

| | Open source | Proprietary |
| --- | --- | --- |
| Metrics | **Prometheus** | **New Relic**, **Datadog**: one product for everything |
| Dashboards | **Grafana** | |
| Logs | **Loki** (with Promtail) | |
| Traces | **Jaeger** | |

The Grafana stack is common in enterprises. If you lack the team and time to run all those pieces, a hosted product is simpler, which is why the demo uses New Relic. You are not meant to memorise the code; watch how the practices show up in it.

### The logger

Set up once, before the application starts. A `get log level` function returns **debug** locally and **info** in production, and a setting chooses the output format: `console` for development, `json` for production. Switching it and restarting shows the same start-up events (connected to the database, started the background job server, started the server) first as JSON, then as readable lines.

### The middleware

A New Relic middleware wraps the whole app, so **every incoming request is instrumented**. A second one, for enhanced tracing, adds attributes to that request's transaction: service name, environment, client IP, user agent, **request ID**, user ID, tenant ID and the response status. The transaction travels in the request **context**, so later layers can use it, and validation, service and database work all belong to **one trace**.

### Inside the service

Simplified from the `CreateTodo` function shown on screen:

```go
func (s *TodoService) CreateTodo(ctx echo.Context, userID string, payload *todo.CreateTodoPayload) (*todo.Todo, error) {
	txn := newrelic.FromContext(ctx.Request().Context()) // the request's trace
	defer txn.StartSegment("todo.create").End()          // one step inside it

	txn.AddAttribute("user.id", userID)
	txn.AddAttribute("todo.title", payload.Title)

	log := middleware.GetLogger(ctx).With().
		Str("operation", "create_todo").
		Str("todo_title", payload.Title).
		Logger()
	log.Info().Msg("creating new todo")

	item, err := s.todoRepo.CreateTodo(ctx.Request().Context(), userID, payload)
	if err != nil {
		log.Error().Err(err).Msg("failed to create todo")
		txn.NoticeError(nrpkgerrors.Wrap(err)) // the error joins the trace
		return nil, err
	}

	log.Debug().Str("todo_id", item.ID.String()).Msg("todo created") // not shown in production
	return item, nil
}
```

The pattern at every important point is: **log it** at the right level, and **attach it to the trace** (the priority, the parent to-do ID, the operation, the resulting error). At the end it also logs a **business event** with the new to-do's ID, title, category and priority.

> [!NOTE]
> `defer ... .End()` ends the **segment** for this function, not the whole transaction. The segment is one span of the trace; the middleware owns the transaction.

### In the dashboard

With the output set to JSON and the environment to production, calling `GET /todos` a few times **without a token** produces `401` errors. In New Relic:

- the **summary** shows the metrics: average transaction time, throughput, error rate;
- under **errors**, the unauthorized requests appear, each linked to its **log**, which carries the application name, environment, host, level, message, method, route, span ID and timestamp;
- from the log you open the **trace**;
- **transactions** shows per-route error rate and response time, such as for `/todos`;
- the **Go runtime** view shows garbage collection time and memory use (about 3 MB here), with throughput and response time.

## It takes two sides

Observability is a **collective effort**. Developers instrument the code; the infrastructure and DevOps people set up the collection of metrics, logs and traces. It is not one skill you learn once. It is something every production system needs you to keep in mind.

## Numbers worth knowing

My addition.

- Metrics come in **counters** (only go up: requests served), **gauges** (go up and down: open connections) and **histograms** (distributions: request duration).
- Do not judge latency by the average. Watch **percentiles**: a p99 of 3 s means one request in a hundred takes at least that long, even when the average looks fine.
- To keep one trace across **several services**, the trace ID must travel with the request. The standard way is the W3C `traceparent` HTTP header, which OpenTelemetry handles for you.

## Recap

- Logging records events, monitoring watches health over time, observability explains internal state from outputs.
- Three pillars: logs, metrics, traces.
- Alert, then metrics, then logs, then trace.
- Levels: debug, info, warn, error, fatal. Text in development, JSON in production.
- OpenTelemetry is the open standard for instrumentation.
