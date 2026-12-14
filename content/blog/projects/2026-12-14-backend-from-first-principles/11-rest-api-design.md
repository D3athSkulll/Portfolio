---
title: 11. REST API Design
---

*Video: [Complete REST API Design](https://www.youtube.com/watch?v=RG6q57DwV8Y) (2 h 4 min)*

As a backend engineer you will spend a lot of time designing APIs, and this is one of the most important videos in the playlist. There are other styles, such as RPC and GraphQL, but the focus here is **REST**.

REST has been around for years, and people learning backend still get stuck on the same questions:

- Should the path segment be plural or singular?
- When updating a resource, `PATCH` or `PUT`?
- A non-CRUD operation, a custom action: which method?
- Which status code for which situation?

Part of the reason is that when these standards were written, the web was very different. It was mostly **multi-page applications**. Today we mostly build **single-page applications**, where the first request downloads the JavaScript and routing happens on the client.

The aim of this chapter is not to create new standards but to extract rules from the existing ones and stick to them, so you stop re-arguing these questions and concentrate on business logic. The three chapters are:

- this one: history, URLs, methods and idempotency;
- [11.1](./11.1-designing-the-crud-api.md): designing a real API, end to end;
- [11.2](./11.2-custom-actions-and-consistency.md): custom actions, consistency and best practices.

## Where REST comes from

In **1990, Tim Berners-Lee** started a project called the **World Wide Web** to share knowledge with the whole world. Within a year or so he had invented:

1. the **URI** (Uniform Resource Identifier)
2. the **HTTP** protocol
3. **HTML**, the skeleton of a page
4. the first **web server**
5. the first **web browser**
6. the first what-you-see-is-what-you-get **HTML editor**, built into the browser

We still use advanced versions of all of these. But the user base grew exponentially, he had not designed for that scale, and the web was heading towards breakdown.

Around 1993, **Roy Fielding**, co-founder of the Apache HTTP Server project, became concerned about this scalability problem. To make the web scale he proposed **constraints**:

| # | Constraint | What it says |
| --- | --- | --- |
| 1 | **Client–server** | Separate concerns: the client handles UI and user experience, the server handles data storage and business logic. Each can evolve independently |
| 2 | **Uniform interface** | A standard way for components to communicate. Its sub-constraints: identification of resources, manipulation of resources through representations, self-descriptive messages, and hypermedia as the engine of application state |
| 3 | **Layered system** | Hierarchical layers, each seeing only the one next to it. You can add load balancers and proxies without affecting core functionality |
| 4 | **Cache** | Responses must be labelled cacheable or not. Caching cuts server load and speeds up responses |
| 5 | **Stateless** | Each request carries everything needed to understand it. The server keeps no client context between requests, so any server behind a load balancer (round robin or otherwise) can handle it |
| 6 | **Code on demand** (optional) | The server may extend the client by sending executable code such as JavaScript |

Fielding then worked with Berners-Lee on the specification of **HTTP/1.1**, the first standard version of the protocol. In **2000**, after the scalability crisis had been averted, Fielding named and described the web's architectural style in his PhD dissertation: **REST**, Representational State Transfer. It is a recommended read.

### Why "Representational State Transfer"?

- **Representational.** A resource (data or an object) is represented in a specific format, and the same resource can have different representations for different clients. A `user` with `id`, `name` and `createdAt` might go to another server as **JSON** and to a browser as **HTML**. XML is another option.
- **State.** The current condition or attributes of a resource. A shopping cart's state is its items, their quantities and the total price, transferred between client and server with API calls.
- **Transfer.** The movement of these representations between client and server over a common standard, HTTP, using its methods: `GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`, `HEAD`. A `GET` for a web page transfers a representation from server to client.

So: resources have representations, their state is transferred between client and server, and the whole system follows specific constraints to stay scalable. You don't need to memorise this; it is context.

<div class="prose-diagram"><img src="./images/11-rest-name.svg" alt="From the video: One user resource sent as JSON to an API client and as HTML to a browser" /></div>

## Anatomy of a URL

```
https://example.com/blog/rest?q=something#header
└─┬─┘   └────┬────┘└───┬────┘ └────┬────┘ └─┬──┘
scheme    authority   path       query    fragment
```

- **Scheme**: `http`, or `https`, the encrypted version.
- **Authority**: the domain, possibly with a subdomain.
- **Path**: the resource being accessed. `/` means a **hierarchical relationship** between resources.
- **Query parameters**: key–value pairs, mostly on `GET`, giving the server more information such as filters.
- **Fragment**: scrolls the browser to a section of the page.

### What an API URL looks like

This is common industry practice more than a rule:

```
https://api.example.com/v1/books
        └┬┘             └┬┘└─┬─┘
     subdomain      version  resource
```

Take an API for something like Goodreads, with books, authors and reviews.

**Rule 1: resources in the path are always plural.**

```
GET /v1/books          the list of books
GET /v1/books/123      one book
```

The common mistake is writing `/book/123` because we are fetching one book. Don't. The resource is still the books collection, so it stays `books`.

**Rule 2: no spaces or underscores in a URL.** Use lowercase and hyphens. To fetch a book by its **slug**, a human-readable form of one of its properties, take the name "Harry Potter":

1. lowercase it, because the URL travels across servers, clients and operating systems and you don't want case mismatches;
2. replace each space with a hyphen.

```
GET /v1/books/harry-potter
```

**Rule 3: a slash means hierarchy.** `/books/harry-potter` reads as: from the collection of books, this particular one.

<div class="prose-diagram"><img src="./images/11-url.svg" alt="From the video: The parts of an API URL, and a name turned into a slug" /></div>

## Idempotency

An operation is **idempotent** if performing it many times has the same effect as performing it once. For a REST API: however many times the client sends a request, the **resulting state on the server** is the same.

The five main methods (`HEAD` and `OPTIONS` also exist; `OPTIONS` drives the CORS flow):

### GET: idempotent

It only retrieves data. You may object that if someone else adds a book between two calls, the response changes. True, but that is not what idempotency is about. The question is what **side effect your call causes** on the server, and whether call 1,000 causes anything different from call 1. A fetch changes nothing.

### PATCH and PUT: idempotent

Both update. **`PATCH`** changes part of a resource, one or a few fields. **`PUT`** replaces the whole representation with what you send.

To rename a user with `PATCH`, send just `name`. With `PUT` you must send `id`, `name`, `createdAt` and the rest, and the server replaces its copy with yours.

Change a name from `A` to `B`: the first call changes it, the second changes `B` to `B`, and so on. No new side effect.

The two are often used interchangeably, and internally that does little harm, since behaviour makes it obvious what is happening. In a **public API**, follow the semantics: integrators assume you follow the standard, and using `PUT` for a partial update gives them the wrong idea. In practice, with JSON-based single-page apps you almost always update a few fields, so **`PATCH` is what you will see**, and that is the best practice. Replacing whole entities belongs more to the multi-page era.

> [!NOTE]
> My addition: the HTTP specifications guarantee idempotency for `PUT` and `DELETE` but not for `PATCH`. "Set the name to B" is idempotent; "append to this list" or "add 1 to the count", sent as a patch, is not. Design your patches as *set this value* if you want safe retries.

### DELETE: idempotent

The first call deletes user 1. The second finds no such user and returns **404**. So does the millionth. Only the first call changed anything, so it is idempotent even though the responses differ.

### POST: not idempotent

`POST` creates a resource. Send a new book with its name, description and dimensions, and the server inserts it. Send the identical request again (re-run the same cURL) and you get a **second book** with the same details and a different ID. Names can repeat; IDs, generated by the database as UUIDs or serial numbers, tell them apart. A thousand calls, a thousand books.

<div class="prose-diagram"><img src="./images/11-idempotency.svg" alt="From the video: Repeating DELETE leaves the server unchanged while repeating POST creates more books" /></div>

### POST also covers custom actions

Some operations are not create, read, update or delete. The specification leaves `POST` **open-ended** for these.

```http
POST /send-email

{ "target": "someone@example.com" }
```

Nothing is fetched, created, updated or deleted. It is an action you are asking the server to perform: a **custom action**, so it goes under `POST`.

| Method | Use | Idempotent |
| --- | --- | --- |
| `GET` | Fetch | Yes |
| `PATCH` | Update part of a resource | Yes, as described here (see the note) |
| `PUT` | Replace a resource | Yes |
| `DELETE` | Remove | Yes |
| `POST` | Create, and custom actions | No |
