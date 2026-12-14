---
title: 10. Controllers, Services, Repositories, Middlewares and Request Context
---

*Video: [What are controllers, services, repositories, middlewares and request context?](https://www.youtube.com/watch?v=hyc-7w3pee8) (60 min)*

These were going to be three videos, but the topics are so closely related (pretty much all backend topics are) that they are easier to explain together than to repeat in each.

## The request life cycle, inside the server

Client and server talk over HTTP. From the moment a request reaches the server until the client receives the response, a lot happens. That is the **request life cycle**. We have covered the outside part, sending the request and receiving the response. This is the inside part.

1. **Entry point.** The operating system forwards the request to the port your server listens on (3000, 4000, whatever it is), and it reaches your server.
2. **Routing.** You have routes such as `/users`, dynamic routes such as `/users/123`, and so on. The routing algorithm maps the request to a **handler**.
3. **Handler.** Any function you have predefined to handle the request for that API.

<div class="prose-diagram"><img src="./images/10-lifecycle.svg" alt="From the video: Entry point, middlewares, routing, more middlewares, then handler, service, repository and the response going back" /></div>

Then why do we have three components, handler, service and repository, instead of one handler that does everything? You can do everything in one. There is no hard requirement; it is a **design pattern** that makes the code base scalable and maintainable, and makes it easier to add features and debug.

## Handlers (controllers)

*Handler* and *controller* mean the same thing here.

In pretty much every server (the video's experience is Go, Node.js and Python), a handler receives two objects: the **request object** and the **response object**. You take values out of the request, and you send responses and modify response headers through the response. You don't create them; the runtime or framework (Go, Express and so on) hands them to you for every request.

By now the route has told us which API the client is calling, so the handler's job is to get the values needed for processing and to send a response back.

### Step 0: take the data out of the request

| Method | Where the data is |
| --- | --- |
| `GET` | Query parameters |
| `POST` | Request body |
| `DELETE` | Request body, if any |
| `PUT` / `PATCH` | Request body |

### Step 1: binding

The client serialized its data to JSON so it could travel over the internet ([chapter 7](./07-serialization.md)). The first thing the handler does is **deserialize** it into your language's native format: a `struct` in Go or Rust, a dictionary or class in Python. Most frameworks call this **binding** the request body.

In Node.js you may not do this in the handler, because a middleware upstream (something like `express.json()` or body-parser) has already turned the JSON into JavaScript objects. In Go or Python you usually do it explicitly.

If binding fails, reply with **400 Bad Request**, telling the client that something is wrong with the payload, and **stop there**.

### Step 2: validate and transform

An ideal production-grade backend validates **everything** that comes from an external client: path parameters, request body, query parameters, everything, as specifically as possible ([chapter 9](./09-validations-and-transformations.md)). We check that the data is in the expected format, mandatory values are present, nothing is missing, and there is no malicious intent.

After validation you may **transform** the data to make it convenient for the server, for example by **setting defaults**.

Say a `GET /books` API accepts a `sort` query parameter with the value `name` or `date` (the date the book was created).

> [!NOTE]
> A good habit to set up early: try your best to make **all query parameters optional**.

If the client sends plain `/books`, validation passes, because `sort` is optional. In the transformation step we then set `sort=date` (or `name`, depending on the requirement). Without this default, the layers below would need an extra branch for "was `sort` passed or not?". With it, the code is more readable and follows one expected path.

### Step 3: call the service

Now the data is solid. The controller calls the service layer, passing the validated and transformed data, plus whatever else it needs, such as the user ID and permissions from authentication.

### Step 4: send the response

When the service returns, the controller decides the **response code** from the success or failure:

| Outcome | Code |
| --- | --- |
| Success | A 2xx code: `200`, `201`, or `204` (a successful delete returns `204 No Content` with an empty body) |
| Client's mistake | A 4xx code such as `400`, with an error message |
| Server's failure | A 5xx code such as `500` |

For `GET /books` that is `200` with an array of books.

The controller really does **control** the flow of data, from client to server and from server to client: bind, validate and transform, call the service, send the response.

## Services

A service is **just a function**, with nothing to do with any frontend–backend interaction. If you look at a service method, you should not be able to tell that it is used in an API.

It does not decide response codes, care what format the data arrived in, or validate. That is the handler's job, and that is where we draw the line. A service takes data, processes it and returns data.

It is where the **actual processing** of the API happens. It may:

- call repository methods to persist or fetch data;
- send an email or a notification, or call an external API;
- **orchestrate**: take results from several repository methods and merge them into the data the handler needs.

It may not touch the database at all. A service that only sends an email takes the address, sends it, and returns something like:

```json
{ "success": true }
```

## Repositories

The repository (or database layer, whatever your team calls it) takes data, either something to insert or the filtering and sorting options for a fetch, **constructs the database query**, and returns whatever the database returns. In our example it receives `sort`, with value `name` or `date`, and builds the query from that.

It has a **single responsibility**, and one repository method should return **one kind of data**. If you need "all books" and "one book", write two methods. Do not write one method with an optional parameter that returns a single book or all books depending on it.

<div class="prose-diagram"><img src="./images/10-layers.svg" alt="From the video: The handler deals with HTTP, the service with business logic, the repository with database queries" /></div>

In short: **handlers** deal with input and output formats, **services** do the processing, **repositories** make the database calls.

<div class="prose-diagram"><img src="./images/10-restaurant.svg" alt="My analogy: A restaurant analogy: waiter as handler, chef as service, store keeper as repository" /></div>

Here is the split for the books example.

> [!NOTE]
> My sketch, not code from the video.

```ts
// handler: HTTP in, HTTP out
app.get("/books", async (req, res) => {
  const query = listBooksSchema.safeParse(req.query); // validate, default sort = "date"
  if (!query.success) return res.status(400).json({ errors: query.error.issues });
  const books = await bookService.list(query.data, req.userId);
  res.status(200).json(books);
});

// service: plain function, knows nothing about HTTP
const list = (options: { sort: "name" | "date" }, userId: string) =>
  bookRepository.findAll(userId, options.sort);

// repository: one query, one kind of result
const findAll = (userId: string, sort: "name" | "date") => {
  const column = sort === "name" ? "name" : "created_at"; // never paste client text into SQL
  return db.query(`SELECT * FROM books WHERE user_id = $1 ORDER BY ${column}`, [userId]);
};
```

## Middlewares

Run through the life cycle again. Between the entry point and the response there are several function boundaries. You can run functions before routing, after routing, and after your handler, service and repository have done their work. Functions executed **in the middle** of these execution contexts are called **middlewares**.

They are **optional**: you add them depending on your requirements.

### `next`

A handler gets two things by default. A middleware is a kind of handler with one extra capability, so it gets three:

| Object | Use |
| --- | --- |
| `request` | Read and modify the incoming request |
| `response` | Modify headers, or send a response |
| `next` | Pass execution to the next processing context |

`next()` hands over to whatever comes next: another middleware, the routing, or the handler.

A middleware can also **send a response itself**, straight from where it is. Then the request never reaches routing or the handler.

### Why not do it all in handlers?

For the same reason we use functions: so we don't write the same lines again and again. A backend may receive thousands, millions or billions of requests a day, and each one needs common operations: security checks, logging, authentication, data parsing. There are also hundreds or thousands of endpoints, each with its own handler.

You could write a function and call it from every handler, but that is still duplication. Middlewares move the common work into a separate part of the life cycle. And if a check fails, they can respond **before the handler runs**, so we don't waste precious server resources.

### Security middlewares

**CORS.** Browsers stop a page from reading resources outside its own origin unless the remote server sends headers allowing it ([chapter 5.1](./05.1-methods-and-cors.md)). The server is given the request's `Origin`. If it matches our frontend's domain, the middleware adds the allow headers and calls `next()`. If it doesn't match, we add nothing and the browser blocks it by default. This runs for every API call and only needs the request and response objects, which makes it a perfect middleware.

**Security headers.** Headers such as `Content-Security-Policy` should be set on every response, so again a middleware adds them and forwards the request.

**Authentication.** Take the token (a JWT, a session ID and so on) from the headers or wherever your implementation puts it, and verify it.

- **Failure:** send **401 Unauthorized** right there, and terminate the request. It never reaches the handlers.
- **Success:** take what you learned (user ID, role, whether the user is an admin, permissions), put it in the **request context**, and call `next()`.

**Rate limiting.** Stop one client from making too many requests in a short time. Decide a reasonable number for a window and check it per IP address, for example more than 30 API calls in the last 2 seconds. Over the limit, send **429 Too Many Requests**; otherwise call `next()`.

### Other common middlewares

**Logging and monitoring.** For every request, record things like the path (`/users`), the method (`GET`), the query parameters and the body, to a terminal or a log file. It helps with debugging, auditing and reports.

> [!WARNING]
> My addition: be careful logging bodies. Passwords, tokens and personal data should be removed before they reach a log.

**Global error handling.** Every backend should have one, and it is very important. Errors can happen anywhere: in a middleware, a handler or a service. This middleware catches them, works out whether it was the client's fault or the server's, and sends a **structured** error with a `400`-class or `500` status, usually with a message and a code (sometimes called an ID), so the frontend can show friendly messages.

**Compression.** A large JSON response can be compressed with something like gzip. Browsers decompress it, so only the trip over the network is compressed.

**Data parsing.** Serialization, deserialization, binding and even validation and transformation can be moved into middlewares too, depending on your code base and its conventions.

### Order matters

Each middleware passes execution on with `next()`, so the order you register them in is the order the request experiences them.

| Order | Middleware | Why there |
| --- | --- | --- |
| 1 | CORS | An origin that shouldn't have access is turned away as early as possible |
| 2 | Logging | |
| 3 | Authentication | |
| … | your others, routing, handler | |
| Last | Global error handling | It has to be able to see errors from everything before it |

The request flows **one way**. If the error handler sat in the middle and the handler after it failed, the error would have nowhere to go back to.

<div class="prose-diagram"><img src="./images/10-middleware-chain.svg" alt="From the video: A chain of middlewares passing next, with any of them able to respond early, and the error handler collecting errors" /></div>

Spend some time on what order suits your application.

> [!NOTE]
> My addition: "error handler last" is how Express does it, where errors are passed forward with `next(err)` to a handler registered at the end. In frameworks where each middleware *wraps* the next one (Go's `net/http`, for example), the error or panic recovery middleware is registered **first**, so that it wraps everything else. The idea is the same: it must be able to see errors from everything it covers.

## Request context

Where did the authentication middleware put the user ID? In the **request context**. Practically every language and framework has one. The implementation varies, the concept stays the same.

It is **storage, or state, scoped to a single request**. Thousands of clients send thousands of requests, and each request gets its own context attached to it. It is usually a set of **key–value pairs**, readable and writable by every middleware and handler that the request passes through.

This means a value set in one place can be read later **without passing it explicitly**, so the parts of the system are not tightly coupled.

<div class="prose-diagram"><img src="./images/10-context.svg" alt="From the video: One context per request, written by middlewares and read by the handler further down" /></div>

### Example: who is inserting this book?

The client calls `POST /books`.

1. Upstream, the authentication middleware verifies the token and saves the user ID, role and permissions in the context.
2. The handler wants to insert a row, and the `books` table has a `user_id` column.
3. It takes the user ID **from the context, not from the client's payload**.

Why? A client with malicious intent could send **someone else's** user ID and do things in their name. The same applies to permission checks: take the role from what authentication proved, then decide whether this user may insert a book.

### Example: a request ID

A middleware near the start generates a unique ID, say a UUID, and stores it in the context. Logs include it. When calling other services, for example in a microservice architecture, send it along in a header such as `X-Request-ID`. When debugging or auditing, you can then trace one request: where it started and every service it called.

### Cancellation and deadlines

The request context also carries **cancellation signals**, abort signals and **deadlines** to downstream services, so that our service doesn't hang forever.

## Recap

- Life cycle: entry point → middlewares → routing → handler → service → repository → response.
- **Handler**: bind, validate and transform, call the service, choose the status code.
- **Service**: business logic and orchestration, no HTTP.
- **Repository**: one method, one query, one kind of result.
- **Middleware**: shared work with `request`, `response` and `next`; it can end a request early; order matters.
- **Request context**: per-request key–value state for identity, request IDs, and deadlines.
