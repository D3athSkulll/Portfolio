---
title: 16. Error handling and fault tolerance
---

*Video: [Error Handling and Building Fault Tolerant Systems](https://www.youtube.com/watch?v=8NaM_9aKS24) (1 h 9 min)*

In backend development errors are a normal part of building applications. Database queries will sometimes fail. External APIs will sometimes time out. Users will send bad data that breaks your API if you are not ready for it. Your business logic will hit edge cases you did not expect.

So the question is not **whether** errors will happen, but **how you will handle them** when they do.

The video has no tools, frameworks or code in it. It is about a **mindset**: a fault-tolerant one, in which you are prepared for the worst, know how bad it can get, and know what to watch.

This chapter comes in three parts:

- this one: the types of error;
- [16.1](./16.1-detecting-and-recovering.md): catching problems before they spread, monitoring, and recovering;
- [16.2](./16.2-global-error-handling.md): the global error handler, and security.

<div class="prose-diagram"><img src="./images/16-error-types.svg" alt="From the video: five kinds of error, which are logic, database, external service, input validation and configuration errors" /></div>

## 1. Logic errors

These are the sneaky ones, hard to detect and hard to fix, and in the video author's experience **the most dangerous**. Nothing crashes. The code runs and does the **wrong thing**.

An online store that applies a discount twice can end up with negative shipping costs. The app is up, every request returns success, and the business loses money on every order. Such a bug can go unnoticed for weeks or months if nobody is monitoring for it or reporting it.

Where they come from:

- **Misunderstood requirements.** A point in a discussion with a client or product manager was unclear, you noted down the wrong thing, built it, and with thin testing it reached users.
- **An algorithm implemented wrongly.** A discount scheme that depends on a user's behaviour and purchase history is complicated, and one small miscalculation is enough.
- **Edge cases nobody thought about**, such as an unexpected sequence of actions in a payment or discount flow.

Where money or security is involved they can corrupt data and produce wrong business results for a long time.

## 2. Database errors

Most applications depend heavily on their database, so these can bring the whole system down.

**Connection errors.** The application can't reach the database: the network is down, the server is overloaded, or you have run out of **connections in the pool**. (A **connection pool** keeps a few TCP connections to the database open so each request doesn't pay for a new handshake.) The backend returns `500`s and the front end shows empty screens.

**Constraint violations.** An operation breaks a rule of the database:

- **unique**: creating a user with an email that already exists;
- **foreign key**: inserting an order with a `customer_id` that isn't in `customers`.

Many of these point at a weak **validation layer**, in the front end or the back end. But some cannot be prevented by validation: only the database knows whether an email is already taken. For those, the job is to **turn the error into a friendly message** ("this email is already registered, try another"), or it bubbles up as a `500`.

**Query errors.** Malformed SQL, such as a misspelt table:

```text
select * from custoemrs;
```

Or a query so complex that it **times out**.

**Deadlocks.** Two or more operations each wait for a lock the other holds, a circle that none of them can leave. These are particularly tricky.

> [!NOTE]
> My addition: Postgres notices a deadlock itself and aborts one of the transactions with an error (code `40P01`), so the right response is to run that transaction again. Taking locks in the same order everywhere makes deadlocks much less likely.

## 3. External service errors

Modern applications depend on payment processors, email providers, object storage such as S3, Redis, authentication providers such as Clerk or Auth0, and more. **Each one is a point of failure you don't control.** Giving them up is not practical, since they stand for years of effort you would have to repeat, so expect failures and decide in advance what you will do.

**Network.** Connection timeouts, DNS failures, **network partitions**. The internet is not perfect; plan for this.

**Authentication.** The provider rejects a request: bad credentials, an expired token, insufficient permissions. And using an auth provider does not make you secure by itself. You still have your own backend, which can, for one thing, write sensitive user information into its logs.

**Rate limiting.** Providers limit how often you may call them, to stop abuse. A traffic surge, or a logic bug calling an API in a loop, gets you `429 Too Many Requests`. The strategy is **exponential backoff**: on a `429`, wait and try again; if it still fails, double the wait (1 minute, 2, 4 and so on) until a request succeeds.

**Outages.** Services go down, through incidents or maintenance, sometimes a large cloud provider and everyone built on it. Handle it gracefully with **fallbacks**: if Redis goes down, fall back to a second node or an in-memory cache, so that important flows such as payments and orders keep working.

> [!NOTE]
> My addition: give the number of retries a limit, add a little randomness (**jitter**) to each wait so that all your workers don't retry at the same instant, and obey the `Retry-After` header when the service sends one.

## 4. Input validation errors

Users send data that doesn't meet your rules. The validation layer at the entry point is the **first line of defence** against bad or malicious input ([chapter 9](./09-validations-and-transformations.md)).

| Check | Examples |
| --- | --- |
| **Format** | is this an email, a phone number, a date? Custom formats should be spelled out and nothing else accepted |
| **Range** | a number too large or too small, a string too long or short, an array with fewer than 3 or more than 100 items |
| **Required fields** | is every mandatory field present? |

Answer with `400 Bad Request`. These are the **easiest errors to expect and handle**, because you already know your own rules. So make the validation layer strong, whatever you are building.

## 5. Configuration errors

These stop an app from starting, or make production behave oddly. They usually appear when you move between **development, staging and production**.

You add `OPENAI_API_KEY` to your `.env` file, the pull request is merged, and nobody adds the variable to production's parameter store. The deployment succeeds. Then one of two things happens:

- **The app validates its configuration at start-up and refuses to start.** This is the best case. With a setup like **blue-green deployment**, the old version keeps serving until the new one starts successfully, so users notice nothing.
- **The app doesn't check, starts anyway, and fails at runtime.** The first time someone uses the image generation feature, the key is missing and they get a `500`. This is the worst case.

<div class="prose-diagram"><img src="./images/16-config.svg" alt="From the video: a missing environment variable either stops the app at start-up, which is preferred, or surfaces later as a 500 for a user" /></div>

**Check every required setting before the server starts**, and crash there if any is missing or corrupt. Configuration management is the next video.

Next: [16.1](./16.1-detecting-and-recovering.md).
