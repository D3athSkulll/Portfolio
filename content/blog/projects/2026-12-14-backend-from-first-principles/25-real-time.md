---
title: 25. Real-time backends
---

*Video: [25. Real-Time Backends](https://www.youtube.com/watch?v=wUQryt697cs) (52 min)*

By now our backend has authentication, a database, services, repositories, caching, background jobs and object storage, and everything it has ever done has had one shape: **the browser asks and the server answers**.

A new requirement, from the product side and fairly ordinary. In a task management app, two people are looking at the same board. One drags a task from *to do* to *in progress*. The other, somewhere else in the world, should see it move **live**, without refreshing or navigating.

The limitation shows up immediately. **The client starts every conversation**; the server cannot speak first. It can reply to something the browser asked for, even hold that reply a long time, but it has no way to start. ([HTTP](./05-http.md) again.)

- this page: polling, long polling and server-sent events
- [WebSockets](./25.1-websockets.md): the handshake, frames, masking and heartbeats
- [Scaling real-time](./25.2-scaling-real-time.md): machine limits, pub/sub, catching up and fan-out

<div class="prose-diagram">
  <img src="./images/25-phone.svg" alt="My analogy: polling, long polling, server-sent events and WebSockets as telephone habits" />
</div>

## Polling

If the server cannot tell us something changed, the client has to **keep asking**, in a loop. Every 3 seconds:

```text
GET /api/boards/412/changes
```

Usually the answer is no. Occasionally it is yes, and the server sends the change, or just says to refetch the board.

In the demo, two browsers poll every 3 seconds, each with a counter of requests and of "unchanged" answers. Both climb almost all the time: **2 of 24** requests carried a change, **8%**.

<div class="prose-diagram">
  <img src="./images/25-poll.svg" alt="From the video: a row of polls, almost all answering that nothing changed" />
</div>

For an internal tool with a few users, polling every few seconds is a perfectly reasonable decision. For a product at scale it breaks, on three counts.

**Delay.** A change waits, on average, **half the interval** before anyone sees it: 1.5 seconds at 3 seconds. Pure arithmetic.

**Cost.** So poll every second? First count what you already have. **10,000** people with the board open, one request each every 3 seconds, is **3,333 requests a second**, forever. Each goes through the load balancer, authentication (validating a token), logging (writing a line), the service layer, a database query and serialisation: about **3,000 queries a second** almost all answering "nothing changed". At a 1-second interval it is 10,000 a second: snappier, and three times the bill.

The cost of polling **scales with the number of users, not the number of events**. A board where nothing happens all day costs as much as one with a change every second: **28,800 requests per viewer** per day either way. You pay for the requests, when what carries value is the changes.

**Battery.** On a phone, every poll wakes the **radio**, one of the most expensive things a phone does. The loop drains battery and data for nothing.

We want two things: **the server should speak first**, and we should **pay for actual events**, not for viewers.

## Long polling

The first idea: if the server can only answer, **let it take its time**. The browser sends a request and the server **holds it open**, sometimes for a minute. When something happens, it responds, the request closes, and the browser immediately sends another.

It is written up, with its problems, in [RFC 6202](https://www.rfc-editor.org/rfc/rfc6202). The main one is the **gap**: after a response the browser has to process it and open a new request, and meanwhile the server has no way to reach you. Average latency is about one network transit; in the worst case it is **more than three**.

It worked, and served real-time features for years.

> [!NOTE]
> With a cursor ("send me what came after 41"), changes that happen during the gap are delayed, not lost. Without one, they can be missed.

## Server-sent events

A little cleverer: what if **the response never ends**?

The browser makes an ordinary `GET`. The server answers `200` with `Content-Type: text/event-stream` and does not close the connection. Whenever it has something, it writes a little more text into the same response.

```text
GET /api/events HTTP/1.1
Accept: text/event-stream

HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive
```

It is not a new protocol, just HTTP. Watching it with `curl -N`:

```text
id: 4
event: task.moved
data: {"seq":4,"kind":"task.moved","task":{"id":"t_4123","title":"Measure the fan-out cost","column":"doing","order":4},"actor":"ava","at":"2026-08-28T19:30:42.623697491Z"}

id: 5
event: task.moved
data: {"seq":5,"kind":"task.moved","task":{"id":"t_4120","title":"Split the uploader into parts","column":"done","order":1},"actor":"ava","at":"2026-08-28T19:30:47.630668171Z"}
```

The specification has just **four fields**:

| Field | Meaning |
|---|---|
| `data` | the payload, for the client to render |
| `event` | its name: `task.moved`, `task.created`, `task.deleted` |
| `id` | which event this was |
| `retry` | how long to wait before reconnecting |

The browser implements this standard itself, **including reconnection**. If the connection drops, it waits, reconnects and sends a **`Last-Event-ID`** header with the last `id` it saw, without any code of yours, so the server can send everything since.

> [!NOTE]
> A blank line ends each event, and a line starting with `:` is a comment, handy as a keep-alive. `Last-Event-ID` is sent on the automatic reconnect, not after a reload, and it only helps if **your server** implements the replay.

SSE is not a toy version of WebSockets. **Uber's** push platform, which tells a driver about a trip, was built on it. **LinkedIn's** instant messaging, with typing indicators and read receipts, used it. And every **LLM API** streams its tokens to your terminal or browser this way: the words appearing one at a time are `data` fields.

> [!NOTE]
> Uber has since moved that platform to gRPC. LLM APIs usually stream in response to a `POST`, read with `fetch`: the same text format, but not the browser's `EventSource`, which only does `GET`, cannot set headers, and is the thing that reconnects for you. Also, over HTTP/1.1 a browser allows only **6 connections per origin**, so several tabs holding streams open can starve the site; HTTP/2 removes the problem.

### The limitation

It is in the name. The **server** can talk all day, but the browser cannot send anything back on that connection. Dragging a task needs a separate `POST /api/tasks`. For many products that is completely fine. For our live board we want **both directions on one connection**.

<div class="prose-diagram">
  <img src="./images/25-three.svg" alt="From the video: long polling, server-sent events and WebSocket compared by how the connection is held and used" />
</div>

## Recap

- HTTP lets only the client start.
- **Polling** costs per viewer and is late by half an interval on average.
- **Long polling** holds the request open, with a gap between requests.
- **SSE** is one endless HTTP response with automatic reconnect, server to browser only.

Next: [WebSockets](./25.1-websockets.md).
