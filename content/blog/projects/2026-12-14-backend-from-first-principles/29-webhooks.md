---
title: "29. Webhooks"
---

*Video: [29. Webhooks: how the server calls you](https://www.youtube.com/watch?v=eWM0CVReP04) (56 min)*

## The premise so far

Every chapter up to now assumed that **the client always starts the connection** and the server answers. It is never the other way round. [Real-time systems](./25-real-time.md) bent this, so the server could send without being asked, but the primitive did not change: the client still opens the connection first, and only then can the server push down it.

This chapter is a different kind of communication: **service to service**, between two back ends. No browser, no open stream, no human. Our back end needs to know about something that happened inside somebody else's.

## A payment

The task board gets a pricing page and a paid plan, with payments through **Stripe**. When a payment succeeds, it succeeds **in Stripe's system, not ours**. We must learn about it before we unlock the plan for that user.

Why not let the user's browser tell us?

1. **It is not reliable.** It is the user's network, not ours. There can be a network error, the user may close the tab, the machine may crash. The signal is lost in any of these.
2. **It is not secure.** Anything on the client can be modified. A fake "payment succeeded" from a browser is easy. Our server must get the signal, and be the only source of truth.

## First attempt: ask

The brute-force answer, as in the real-time chapter: our server polls Stripe's API, say every second. While the answer is "pending" we keep polling; when it becomes failed or succeeded we update the database and tell the front end. Three problems:

| Problem | Detail |
|---|---|
| **Delay** | Polling every second adds half a second on average |
| **Waste** | Every "still pending" request was for nothing: 60 a minute per payment |
| **Load** | 10,000 merchants polling every second is 10,000 requests a second on the provider. They will rate-limit you aggressively, and if you can only poll every 60 seconds your average delay becomes 30 seconds |

## Flip the direction

Stop asking. Trust the provider to **tell us** when it happens. That is a **webhook**.

<div class="prose-diagram">
  <img src="./images/29-flip.svg" alt="From the video: polling asks Stripe every second; with a webhook Stripe sends payment succeeded to our /hooks/stripe endpoint." />
</div>

There is nothing fancy about it: a webhook is **a plain HTTP `POST`** that the provider sends to **a URL we gave them**, with the event data as JSON.

```http
POST https://our.example/hooks/stripe
```

It is a reverse API call. Normally we call their API; with a webhook they call ours.

<div class="prose-diagram">
  <img src="./images/29-doorbell.svg" alt="My analogy: polling is opening the door every minute to look; a webhook is a doorbell, and you still check who rang." />
</div>

## History

In **2007, Jeff Lindsay** argued that the web needed something like the Unix pipe: a way for one service to **push** its output to another when something happens. He called them **web hooks**, user-defined callbacks made with HTTP `POST`, comparable to redirecting standard output in a terminal. About two years later engineers at Google built a protocol for blog feeds on the same idea, **PubSubHubbub**.

## The words

Every provider's documentation uses them a little differently.

| Term | Meaning |
|---|---|
| **Provider** (sender) | The system where the event happens |
| **Consumer** (receiver) | Us |
| **Endpoint** | The URL on our side that receives the `POST` |
| **Event** | Something that happened: `payment succeeded`, `task.moved` |
| **Delivery** | **One attempt** to send one event to one endpoint |
| **Subscription** | Our registration: our URL and the event types we want |

Keep "delivery" separate from "event": **one event can have many deliveries**. Always build on the assumption that an event is delivered more than once.

## A real delivery from GitHub

The video builds a small receiver in Go with three parts: `cmd/hooks` sets up one route, `POST /hooks/github`; `internal/inbox` is the handler, which reads the whole body, checks the signature, records the delivery id and answers; and `internal/verify` does the signature check.

It runs on a Linux box with **no public address**, so a **tunnel** (Cloudflare Tunnel here; ngrok is another) gives local port 8081 a public HTTPS URL. On the repository he adds a webhook: that URL, JSON content, a secret, and only the `push` event. GitHub immediately sends a `ping`, and each push then produces one `POST`:

```http
POST /hooks/github HTTP/1.1
Host: <random-name>.trycloudflare.com
Content-Type: application/json
X-GitHub-Event: push
X-GitHub-Delivery: f3ff8f3a-a937-11f1-9262-e01ad97f4f7f
X-Hub-Signature-256: sha256=<hex digest>

{"ref":"refs/heads/main","before":"…", …}
```

| Part | Tells us |
|---|---|
| `X-GitHub-Event` | The type of event |
| `X-GitHub-Delivery` | A unique id for this delivery |
| `X-Hub-Signature-256` | The signature, covered on the next page |
| Body | The event data |

The receiver answers `202`. GitHub also keeps its own record of each delivery: headers, payload and your response.

## Did it arrive?

The provider decides from two things.

**1. The status code.** Any `2xx` is success (`200` or `202`, it rarely matters). A `3xx`, `4xx` or `5xx` is a failure.

**2. The clock.** You have a deadline:

| Provider | Time to answer |
|---|---|
| GitHub | 10 seconds |
| Shopify | 5 seconds |
| Slack | 3 seconds |
| Microsoft Graph (Outlook and friends) | 3 seconds |

Check the provider's documentation. **A missed deadline is a failure**, and a failure usually means a retry.

## Registering an endpoint

The registration form asks for a **URL**, a **secret** and a list of **event types**.

With several providers, give **each its own URL**: `/hooks/github`, `/hooks/stripe`. Never a shared `/hooks/callback`. Each has its own headers, signature scheme and retry behaviour, so each handler should know exactly one provider.

### The handshake

Some providers first test the new URL and send events only after the right answer:

| Provider | Challenge |
|---|---|
| Microsoft Graph | Sends a validation token, which you return as plain text |
| Discord | Sends a ping, expects a pong |
| Amazon SNS | Sends a subscription confirmation with a URL you must visit |

Why bother? The provider will `POST` to **whatever URL was typed**. Without a handshake, someone could register a **victim's** address, subscribe to every event type, and have AWS, Stripe or GitHub hammer the victim: a denial of service by proxy.

## Developing locally

A webhook is an **inbound** request from the internet. Your home router does not forward it to your laptop, and `localhost` means nothing to a server out there. So during development, use a **tunnel**: it gives a temporary public HTTPS URL that you register, and forwards requests to your local port.

## Recap

- A webhook is the provider sending a `POST` to your URL when something happens. It replaces polling.
- An event can have many deliveries.
- Answer `2xx` within the provider's deadline or it counts as failed.
- One URL per provider; expect a handshake; tunnel for local development.

Next: [proving who sent it](./29.1-proving-who-sent-it.md)
