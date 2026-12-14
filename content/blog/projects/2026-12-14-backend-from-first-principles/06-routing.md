---
title: 6. Routing
---

*Video: [What is Routing in Backend? How Requests Find Their Way Home](https://www.youtube.com/watch?v=SubuU1iOC2s) (24 min)*

HTTP methods express the **what** of a request: your intent. Fetch, add, update or delete. Routing expresses the **where**: which resource you want that action performed on.

`GET /api/users` says *I want to fetch* (method) *users* (route). The server takes the two together and maps them to a particular **handler**, a set of instructions that runs the business logic and database operations and returns the data.

> Routing is mapping URL parameters to server-side logic. That is all there is to it.

## The method and the path form one key

The demo is a React app, with its traffic watched in Burp Suite. `GET /api/books` returns a list of books:

```json
{ "data": [
  { "id": 1, "title": "Book 1", "author": "Author 1" },
  { "id": 2, "title": "Book 2", "author": "Author 2" }
] }
```

`POST /api/books` sends a new one, and the response returns all the books, now including it:

```json
{ "id": 3, "title": "Book 3", "author": "Author 3" }
```

The path is identical in both requests, yet they never clash, because the server first checks the method, then the route, and the two together form a unique key. In `/api/books`, `books` is called a **resource**, a term the REST chapter returns to.

<div class="prose-diagram">
<img src="./images/06-method-path.svg" alt="From the video: the method and path together select one handler" />
</div>

## Static routes

`/api/books` is a **static route**. It has no variable part: the string is constant, nothing in it changes from request to request, and it always leads to the same kind of data. Both the `GET` and the `POST` above use static routes.

## Dynamic routes and path parameters

`GET /api/users/123` means *fetch the details of the user whose ID is 123*. The `123` changes from request to request, so on the server the route is declared with a slot:

```text
r.GET("/api/users/:id", handler)
```

The colon marks a dynamic segment. You will see this convention in Java, Python, Node.js, Go and Rust alike. Read the match piece by piece: the method `GET` matches, then `/api`, then `/users`, and whatever string comes next drops into the slot called `id`. The handler can use it for a database lookup. The demo just echoes it back, to show it arrived:

```json
{ "message": "Dynamic route: User ID is 123" }
```

A second button requests `/api/users/456`, and the same handler serves it.

> [!NOTE]
> `123` looks like a number, but everything taken from a URL arrives as a **string**. Converting it is the job of the validation and transformation step.

`123` here is a **path parameter**, also called a **route parameter**: it sits after a `/` and is part of the route itself. It reads almost like a sentence, which is much of the point of REST-style APIs.

## Query parameters

The second kind of parameter follows a question mark, as key-value pairs:

```text
GET /api/search?query=some+value
```

```json
"Search results for: some value"
```

The user typed "some value" into a search box; the `+` is how the space travels in a query string. The server matches the handler on the method and `/api/search`; the part after `?` is extra input, not part of the match.

Why have two kinds? `POST` and `PUT` requests can carry data in a body. A `GET` request has no body, so the values must go in the URL. You *could* write `/api/search/some+value`, but that abuses the path. A path segment carries **meaning** ("the user with ID 123"); a search string is just an input to the operation.

So query parameters carry the metadata of a request: filters, sort field and order, and, most commonly, pagination.

```text
GET /api/books
```

```json
{
  "data": [ { "id": 1, "title": "…" } ],
  "total": 100,
  "page": 1,
  "totalPages": 5,
  "limit": 20
}
```

The server sends page 1 by default, twenty at a time, and tells the client how much more there is. For the next page the client asks:

```text
GET /api/books?page=2
```

<div class="prose-diagram">
<img src="./images/06-anatomy.svg" alt="From the video: a URL split into static path, path parameter and query parameters" />
</div>

## Nested routes

Not really a separate type, but a practice you will meet everywhere, in any API of even medium complexity: nesting resources to express a relationship. The demo request is `GET /api/users/123/posts/456`, which has two path parameters, and answers:

```json
{ "message": "User 123 - Post 456" }
```

Each level is a meaningful route of its own, with its own handler.

| Request | Meaning |
|---|---|
| `GET /api/users` | all users |
| `GET /api/users/123` | the user 123 |
| `GET /api/users/123/posts` | all posts by user 123 |
| `GET /api/users/123/posts/456` | post 456 by user 123 |

<div class="prose-diagram">
<img src="./images/06-nesting.svg" alt="My analogy: a nested route reads like a postal address, from the widest area to the exact door" />
</div>

## Versioning and deprecation

The demo has two routes, `/api/v1/products` and `/api/v2/products`:

```json
// GET /api/v1/products
{ "data": [ { "id": 1, "name": "Product 1", "price": 100 },
            { "id": 2, "name": "Product 2", "price": 200 } ] }

// GET /api/v2/products
{ "data": [ { "id": 1, "title": "Product 1", "price": 100 },
            { "id": 2, "title": "Product 2", "price": 200 } ] }
```

The example is small (`name` became `title`), but the need is real. You served a web app, then a mobile app arrives that needs a different shape. You could invent `/api/new-products`, or you can **version** the API. That states your intent clearly and leaves a clean path forward:

<div class="prose-diagram">
<img src="./images/06-versioning.svg" alt="From the video: release v2, announce v1 as deprecated, give clients a window, then remove v1" />
</div>

You release V2, announce that V1 is **deprecated**, give frontend engineers a window to migrate, and finally remove V1, after which V2 is the stable version. Breaking changes get a stable, predictable workflow.

## The catch-all route

What happens to `GET /api/v3/products`, which no handler serves? By default the client may get nothing useful back. So register one last route that matches anything (`/*`), **after** all the others. Whatever falls through every earlier match lands there and gets a friendly message:

```http
HTTP/1.1 404 Not Found

{ "message": "Route not found" }
```

```text
GET  /api/books           → list books
POST /api/books           → create a book
GET  /api/users/:id       → one user
*    /*                   → 404, route not found
```

## Recap

- Method is the intent, path is the target; together they pick a handler.
- Static paths are fixed; dynamic ones have `:slots`.
- Path parameters identify a resource; query parameters refine the request.
- Nest to express relationships, version to change safely, catch everything else.
