---
title: "28. OpenAPI"
---

*Video: [28. OpenAPI: The universal contract between clients and servers](https://www.youtube.com/watch?v=CwKsU84jIWs) (44 min)*

## Where does the knowledge of an endpoint live?

Go back to the task board from [the real-time chapter](./25-real-time.md). It has a route table with about six routes, and each has a handler. The move handler takes a JSON body with three fields, `taskId`, `to` and `actor`:

```go
type moveRequest struct {
    TaskID string `json:"taskId"`
    To     string `json:"to"`
    Actor  string `json:"actor"`
}
```

Depending on what happened downstream, in the service layer or the repository layer, it answers with a different status code: `200` for success, `400` or `404` for a client error, `500` or `502` if something went wrong on our side.

The React front end knows all of this:

```js
fetch("/api/move", {
  method: "POST",
  body: JSON.stringify({ taskId, to, actor }),
});
```

It knows the path, it knows the three fields, and it knows that `404` means the task does not exist. So where does this knowledge live? In three places:

1. **The back-end handler**, the code that actually reads the body.
2. **The front end's** `fetch` or `axios` call, the calling point.
3. **A document**, if the engineer who wrote or integrated the API keeps one: "POST /api/move; `taskId`, `to`, `actor`; 400, 404, 502".

Three copies of the same knowledge, and the problem is keeping them in sync.

### The rename

A colleague renames `to` to `column`, because it reads better. They update the handler. They update the front end too, because otherwise the server's validation would reject the requests. But a document does not enforce any behaviour, so it gets forgotten.

A few sprints later, a new engineer who never touched this endpoint needs it on another page. They don't read the handler, which is the real source of truth. They read the document, which *says* it is the source of truth. They send `to`, and get a validation error.

<div class="prose-diagram">
  <img src="./images/28-three.svg" alt="From the video: the Go handler and the React fetch call were updated to column, the document still says to, and a new page built from the document gets a 400." />
</div>

That is the problem of having more than one source of truth.

## Why this only happens across the network

Inside one codebase it does not happen. Suppose a Go function has a signature:

```go
func moveTask(req MoveRequest) Event
```

It is called in many places. If someone renames a field of that struct, or changes a field from string to integer, every caller that is now wrong fails **at compile time**. You find out during development and fix it.

A remote call across the network, here across HTTP, has no such protection, **because there is no signature**. A renamed field or a changed type is found at run time, by the caller.

So the goal of this chapter is to **give the remote call a signature**: the same protection we have inside our own boundary. We want to write down, and freeze:

- which routes exist,
- which query and path parameters each takes,
- which request body fields it expects, down to each field's data type,
- which responses can come back.

Not in a text or Markdown file, but in a programmatic document that lets us **enforce** the contract across the network. The specification for that document is **OpenAPI**.

An **OpenAPI description** is a file, in JSON or YAML, that lists your endpoints and, for each one, its inputs, its outputs and its behaviour. For the board, `openapi.yaml` lists `GET /api/board`, `POST /api/move`, `GET /api/poll`, `GET /api/events` and `/api/instance`.

<div class="prose-diagram">
  <img src="./images/28-menu.svg" alt="My analogy: the description is a menu, each operation a dish, parameters and body the choices you make, responses what arrives, schemas the recipe card." />
</div>

## Where it came from

In 2010 a startup called **Wordnik** had an API and about six engineers. Customers wanted **client libraries** for it, in Python, PHP and JavaScript, and documentation for each. Tony Tam, who started the specification, explained the motivation in a talk ("Rapid REST API development with Swagger + Scala", 2013): **you write code faster than you can document it**. His slide shows the code pulling further ahead of the docs over a year (48 against 22).

So the idea was: **the server should describe itself**, in a file, and then separate programs read that file:

- one renders **documentation** with a friendly UI,
- another generates **client libraries** in PHP, Python, JavaScript, Go, Rust, anything.

The file is only a description of the back end. It ties you to no language. The one thing everything depends on is **a promise that the file is true**.

And it is structured (JSON or YAML) and not free text so that any program can parse it, search it, format it and operate on it.

### The history

| When | What happened |
|---|---|
| 2010 | Wordnik writes a JSON description of its API and a page that builds a UI from it. A designer on the team names it **Swagger** |
| 2011 | Swagger 1.0 is open sourced |
| 2014 | Swagger 2.0; adoption starts to grow |
| 2015 | SmartBear, a tools company, takes over Swagger |
| November 2015 | The specification is donated to the **OpenAPI Initiative** under the Linux Foundation. Founding members: 3Scale, Apigee, Capital One, Google, IBM, Intuit, Microsoft, PayPal, Restlet, SmartBear |
| January 2016 | Renamed **OpenAPI**, with no change of content: OpenAPI 2.0 and Swagger 2.0 are the same thing |
| September 2025 | 3.2.0, the current version when the video was made |

Although 3.2.0 is current, he still writes **3.1**, because most tools support 3.1 and not yet 3.2. A tool that only understands 3.0 cannot read a 3.1 file.

## What a description gives you

**1. Documentation.** Either a read-only reference, so an integrating engineer can see how an endpoint behaves, or, as most tools offer, an **interactive** page (Swagger UI, Scalar and many others): fill in a sample body, add your token, press "try it out", and see the real response.

**2. Client libraries.** Generated functions instead of hand-written calls:

```ts
const board = await client.getBoard();
await client.moveTask({ taskId, to });
```

**3. Server interfaces and boilerplate.** Code you would otherwise type, maintain, and have to protect from drifting:

```go
type ServerInterface interface {
    GetBoard(w http.ResponseWriter, r *http.Request)
    MoveTask(w http.ResponseWriter, r *http.Request)
}
```

**4. Request validation.** Query parameters, path parameters and bodies checked against the file, without writing the validation code again.

<div class="prose-diagram">
  <img src="./images/28-hub.svg" alt="From the video: openapi.yaml feeding docs, client code, server interface, request validation, a mock server and contract tests." />
</div>

He calls it the most productive thing you can add to a codebase, whether it is back end, front end or infrastructure.

## The definition

From the specification (version 3.2.0):

> The OpenAPI Specification (OAS) defines a standard, language-agnostic interface to HTTP APIs which allows both humans and computers to discover and understand the capabilities of the service without access to source code, documentation, or through network traffic inspection.

Three phrases to notice:

- **Language-agnostic.** It does not care whether the server is Go, Node, Python, Java or PHP. It documents behaviour, requirements and outputs.
- **Humans and computers.** The same file gives people interactive documentation and gives programs something to generate code and validation from.
- **Without access to source code, documentation or traffic inspection.** You don't read the implementation, you don't trust a text document that may be stale, and you don't open the network tab to see how it behaves. You need this one file.

## Four names people mix up

| Name | What it is |
|---|---|
| **OpenAPI Specification** (OAS) | The rulebook: which fields exist and what they mean |
| **OpenAPI Description** (OAD) | **Your file**, `openapi.json` or `openapi.yaml`, which must obey the rulebook |
| **OpenAPI Initiative** (OAI) | The organisation that publishes and improves the specification, part of the Linux Foundation |
| **Swagger** | The old name of the specification; today the name of some tools |

When someone says **"the Swagger file"** they mean your OpenAPI description. When they say **"Swagger UI"** (or the Swagger Editor) they mean one company's tool that renders it.

## JSON or YAML

The description is one object, and you can write it in either. They are interchangeable and most tools accept both. Most people write **YAML**: it is a superset of JSON, and it allows **comments**, which JSON does not.

```json
{
  "openapi": "3.1.1",
  "info": { "title": "Board API", "version": "1.0.0" },
  "servers": [{ "url": "http://localhost:8080" }],
  "paths": { "/api/board": {} }
}
```

```yaml
openapi: 3.1.1
info:
  title: Board API
  version: 1.0.0
servers:
  - url: http://localhost:8080
paths:
  /api/board: {}
```

## Recap

- An endpoint's contract usually lives in the handler, the caller and a document, and they drift apart.
- Inside a codebase the compiler catches a changed signature. Across the network nothing does.
- OpenAPI is a structured description of the API that programs can read: docs, clients, server interfaces, validation.
- OAS is the rulebook, the OAD is your file, the OAI maintains the rules, and Swagger is the old name and now a set of tools.

Next: [anatomy of a description](./28.1-anatomy-of-a-description.md)
