---
title: 5. HTTP, where it all starts
---

*Video: [Understanding HTTP for backend engineers, where it all starts](https://www.youtube.com/watch?v=a3C1DMswClQ) (78 min)*

A backend is huge. Discussing every possible component would take years, so the series sticks to what the large majority of codebases use, say 90%. There are other ways for clients and servers to talk. That starts with **HTTP**, the protocol our browsers most often use to talk to servers, whether to send data or to receive it.

This topic is split over four chapters: the basics and headers (this one), methods and CORS, status codes, and then caching, negotiation and large transfers.

## The two ideas at the heart of HTTP

### 1. Statelessness

HTTP has **no memory** of past interactions. Every request carries everything the server needs to process it: URL, method, headers. Once the server has responded, it forgets. The next request is a new, unrelated event.

So requests must be **self-contained**. To see your profile, the client sends credentials (a cookie or a token) with *every* request, or the server cannot know who is asking.

What this buys:

- **Simplicity.** The server needn't store session information.
- **Scalability.** No single server has to remember you, so requests can be spread over many.
- **Resilience.** If a server crashes, there is no conversation state to restore.

Real applications do need continuity, for logins and shopping carts, so developers add state on top with cookies, sessions and tokens. Chapter 8 is about that.

<div class="prose-diagram">
<img src="./images/05-stateless.svg" alt="My analogy: a counter clerk with no memory, so every visit must bring all the paperwork" />
</div>

### 2. The client-server model

There is always a **client** and a **server**. The client, usually a browser or an app, **initiates** the communication and supplies everything the server needs. The server hosts resources (websites, APIs, files) and waits. It then answers with data, a page, a file or an error.

The client always speaks first.

Throughout, treat HTTP and **HTTPS** as interchangeable: HTTPS is HTTP with encryption and certificates (TLS) added, and the principles are the same.

## Underneath: TCP

Before anything is exchanged, client and server need a connection. HTTP doesn't demand a connection-based transport, only a **reliable** one that doesn't silently lose messages. Of the two common transports, TCP and UDP, TCP is the reliable, connection-based one, and HTTP has traditionally used it (setting up with a **three-way handshake**).

In the OSI model, backend engineers mostly live in the top layer:

<div class="prose-diagram">
<img src="./images/05-osi.svg" alt="From the video: the seven OSI layers, with the application layer highlighted" />
</div>

TCP handshakes and TLS belong largely to network engineering. They are worth knowing, but they are a rabbit hole; we stay at the application layer.

## How HTTP evolved

| Version | What changed |
|---|---|
| **HTTP/1.0** | a new connection for every request and response, which was slow |
| **HTTP/1.1** | **persistent connections** by default, chunked transfer, better caching. Still the version you'll see most in messages |
| **HTTP/2** | **multiplexing** many requests over one connection, **binary framing**, header compression (HPACK), server push |
| **HTTP/3** | built on **QUIC**, which runs over **UDP**: faster connection setup, lower latency, better handling of packet loss, and no TCP head-of-line blocking |

> [!NOTE]
> Server push is listed as an HTTP/2 feature, but it saw little use and major browsers have since dropped it.

## HTTP messages

Two kinds: the **request** the client sends and the **response** it receives. These are the video's examples:

```http
PUT /api/users/12345 HTTP/1.1
Host: example.com
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) ...
Content-Type: application/json
Content-Length: 123
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Accept: application/json
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Referer: https://example.com/dashboard
Cookie: sessionId=abc123xyz456; lang=en-US

{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john.doe@example.com",
  "age": 30
}
```

```http
HTTP/1.1 200 OK
Date: Fri, 20 Sep 2024 12:00:00 GMT
Content-Type: application/json
Content-Length: 85
Server: Apache/2.4.41 (Ubuntu)
Cache-Control: no-store
X-Request-ID: abcdef123456
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
Set-Cookie: sessionId=abc123xyz456; Path=/; Secure; HttpOnly
Vary: Accept-Encoding
Connection: keep-alive

{
  "message": "User updated successfully",
  "userId": 12345,
  "status": "success"
}
```

<div class="prose-diagram">
<img src="./images/05-message.svg" alt="From the video: the parts of a request message and a response message" />
</div>

The **blank line** matters: it says the headers are over and the body begins.

## Headers

Headers are **key-value pairs** carried with a request or a response.

Why a separate section? Why not put all this in the URL or the body? Think of a parcel. The recipient's name, address, phone number and PIN code are written **on the outside**, because everyone who handles it along the way needs them. If they were inside the box, each handler would have to open it.

<div class="prose-diagram">
<img src="./images/05-parcel.svg" alt="From the video's analogy: headers are the label on a parcel, the body is what is inside" />
</div>

### The categories

| Category | Purpose | Examples |
|---|---|---|
| **Request** | tell the server about the client, its preferences and capabilities | `User-Agent`, `Authorization`, `Cookie`, `Accept` |
| **General** | facts about the message itself, in either direction | `Date`, `Cache-Control`, `Connection` |
| **Representation** | how to interpret the body | `Content-Type`, `Content-Length`, `Content-Encoding`, `ETag` |
| **Security** | control how the browser behaves | see below |

Read them this way:

- **Request headers.** `User-Agent` says what kind of client is calling: a browser, Postman, another server, a mobile app. `Authorization` carries credentials such as a bearer token. `Accept` says what content is wanted: JSON, text, HTML.
- **General headers.** `Date` stamps the message, `Cache-Control` carries directives such as `no-cache` or `max-age`, and `Connection` says whether to keep the connection alive or close it.
- **Representation headers.** `Content-Type` is the media type, `Content-Length` the size in bytes, `Content-Encoding` the compression such as gzip or deflate, and `ETag` a unique identifier used for caching.

### Security headers

| Header | Protects by |
|---|---|
| `Strict-Transport-Security` (HSTS) | forcing HTTPS, preventing protocol downgrade |
| `Content-Security-Policy` (CSP) | restricting where scripts, styles and images may load from, against cross-site scripting |
| `X-Frame-Options` | stopping the page being put in an iframe, against clickjacking |
| `X-Content-Type-Options` | stopping the browser guessing the content type, against MIME sniffing |
| `Set-Cookie` with `HttpOnly`, `Secure` | hiding the cookie from JavaScript; sending it only over HTTPS |

## Two ideas headers give us

**Extensibility.** New behaviour can be added by adding headers, including your own custom ones, without changing the protocol underneath. This is how HTTP keeps adapting.

**A remote control.** Headers let the client send instructions that change how the server responds. `Accept` asks for HTML or JSON. `Cache-Control` and `Expires` govern how long something is kept. `Authorization` says who you are, which decides what you may access.

> [!NOTE]
> Caching headers mostly travel the other way, from server to client, but the idea holds: headers steer the other side's behaviour.
