---
title: 7. Serialization and deserialization
---

*Video: [Serialization and Deserialization for backend engineers](https://www.youtube.com/watch?v=vzg90tY3uM0) (22 min)*

## The problem

A client, say a JavaScript app in Chrome (React, Angular, Vue or similar), talks to a server running locally or in AWS, GCP or Azure. They may communicate over HTTP, gRPC or WebSockets; we'll stay with HTTP and REST, which most APIs still use. A request carries a method and URL, then headers, and, for a `POST`, a body:

```json
{ "name": "John" }
```

The app sends an object. The server is written in **Rust**. JavaScript is dynamic and isn't compiled ahead of time; Rust is compiled and strict about types. Their data types are completely different. So how does data leave one machine, cross the internet, and make sense on the other, and back again?

## A common standard

Imagine you had to solve this yourself. The obvious answer is to agree on a set of rules: a format both sides use on the wire, independent of either language.

- Before sending, the client converts its own data **into** that format.
- On receiving, the server converts it **from** that format into its own types, such as a Rust struct.
- The response makes the same trip in reverse.

<div class="prose-diagram">
<img src="./images/07-roundtrip.svg" alt="From the video: a JavaScript object becomes JSON, travels, and becomes a Rust struct, then back again" />
</div>

**Serialization and deserialization** are converting data to and from a common format for transmission or storage, so that different languages and environments can understand each other.

## What about the network layers?

The OSI model describes communication in layers, from the **application layer** at the top to the **physical layer** at the bottom. On the way down your data becomes segments, packets, frames and finally bits on a wire or fibre; on the other side it climbs back up.

As a backend engineer, your mental model can be much simpler: **you send JSON, and the server receives JSON.** What happens in between is not your concern here.

<div class="prose-diagram">
<img src="./images/07-layers.svg" alt="From the video: data goes down the layers to bits and up again; the backend engineer only sees the JSON at both ends" />
</div>

## The families of formats

| Family | Examples | Trait |
|---|---|---|
| Text-based | JSON, XML, YAML | humans can read it |
| Binary | Protobuf, Avro, among others | compact and fast |

This series focuses on **JSON**, which covers most HTTP client-server communication: the video's rough figure is 80%. It is the same approach as choosing HTTP among protocols and PostgreSQL among databases: learn the common one well, and pick up the rest as you need them.

## JSON

JSON stands for **JavaScript Object Notation**. It looks like a JavaScript object, hence the name, but it is used far beyond JavaScript: config files, logs and HTTP APIs.

```json
{
  "name": "John Doe",
  "age": 30,
  "isDeveloper": true,
  "skills": ["JavaScript", "React", "Node.js"],
  "address": {
    "country": "India",
    "phone": 123456
  }
}
```

The rules to remember:

- It starts and ends with braces.
- **Keys are always strings, in double quotes.**
- A value can be a string, number, boolean, array or another object (which follows the same rules).

> [!NOTE]
> JSON also allows `null` as a value, and a whole document may be an array or a single value. Real APIs mostly send objects.

## Watching it happen

Back in the books demo, `POST /api/books` goes out with `Content-Type: application/json` and this body:

```json
{ "id": 3, "title": "Book 3", "author": "Author 3" }
```

The server parses it, adds it to its list and answers with more JSON: an object with one key holding an array of book objects.

```json
{ "data": [
  { "id": 1, "title": "Book 1", "author": "Author 1" },
  { "id": 2, "title": "Book 2", "author": "Author 2" },
  { "id": 3, "title": "Book 3", "author": "Author 3" }
] }
```

The client parses that and renders it on screen. The client here happens to be JavaScript; it could as well be PHP or anything else.

<div class="prose-diagram">
<img src="./images/07-container.svg" alt="My analogy: serialization is like packing furniture flat for shipping and assembling it again on arrival" />
</div>

## Recap

That is the whole idea, and it is not a large one: **agree on a format, convert into it before sending, convert out of it after receiving.** The harder questions, about missing fields, dates and validation, belong to later chapters.
