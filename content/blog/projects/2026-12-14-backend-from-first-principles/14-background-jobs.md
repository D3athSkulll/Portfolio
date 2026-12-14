---
title: 14. Task queues and background jobs
---

*Video: [Task queues and background jobs](https://www.youtube.com/watch?v=r-nQsyguU1Y) (56 min)*

A **background task** (or background job) is any piece of code or workflow that runs **outside the request-response life cycle**.

A client sends a request and the server sends back a response. Anything that happens outside that exchange is background work. It does not have to happen immediately, it is not something the caller is waiting on, and it is not synchronous. So it can be handed to a separate process to finish in its own time.

<div class="prose-diagram"><img src="./images/14-outside-the-cycle.svg" alt="From the video: the request and response happen between client and server; the background task runs to the side of that exchange" /></div>

This chapter comes in two parts:

- this one: why you need them, shown with a sign-up email, and how a task queue works;
- [14.1](./14.1-kinds-of-tasks-and-design.md): the kinds of task, and how to design them.

## The sign-up email

A user signs up to your SaaS product. They type a name, email and password, the front end calls your API, and your backend validates everything. Then it has to send a **verification email**, holding a link or a 6 to 8 digit one-time code, to prove the address really is theirs.

Sending email is not something your server does on its own. You use an **email provider** such as Resend, Mailgun or Brevo. Your backend fills an HTML template with the code or link, adds the recipient, sender and subject, and makes an API call to the provider. The provider checks your API key and so on, sends the email, and replies with success or failure.

So your request handler depends on **someone else's server**, one you don't control. It can be slow, overloaded or down.

### Doing it synchronously

The server validates, writes the user to the database, creates the verification code, and calls the provider, all inside the sign-up request. Suppose the provider is down. Two things can happen:

1. **You handle the error badly.** The exception takes the whole sign-up request with it. The user cannot sign up at all, because of an email.
2. **You handle the error.** Sign-up succeeds and the front end says "we have sent you a verification email". It never left. The user waits, comes back, presses *resend*, and if the provider is still down, is told again that an email was sent.

Both are a bad experience.

### Doing it in the background

The server does the same initial work. But instead of calling the provider, it **packages everything needed to send the email** into a format such as JSON and **pushes it into a queue**. That only records "this function needs to run, at some point, somewhere". Then the server returns `200` or `201` straight away, and the user immediately sees "we have sent a verification email".

On the other side, a **consumer** (or **worker**), a program running as a **separate process** from your API, takes the task off the queue. It turns the JSON back into a native value (a dictionary in Python, an object in JavaScript, a struct in Go) and calls the email provider.

<div class="prose-diagram"><img src="./images/14-sync-vs-queue.svg" alt="From the video: synchronously the sign-up request waits on the email provider; with a queue the server pushes a task and answers at once, and a worker sends the email" /></div>

Does the delay matter? With a short queue the email leaves within milliseconds or a few seconds, even under load perhaps 5 to 10 seconds. A verification link is usually valid for 15 or 20 minutes, so nobody notices.

### When the task fails

Now the provider is down and the worker's call fails. In a synchronous request you would be returning a `500`. Here the task is simply **put back in the queue to be retried**. Libraries do this for you: **Celery** in Python, **BullMQ** in Node.js, **Asynq** in Go.

A common retry schedule is **exponential backoff**: wait 1 minute, then 2, then 4, then 8, doubling after each failure, up to a **maximum number of retries** that you configure, say five.

Large email providers are rarely down for minutes on end; outages usually last seconds. So the task fails once, perhaps twice, and then succeeds, and the user gets the email despite the outage.

<div class="prose-diagram"><img src="./images/14-backoff.svg" alt="From the video: retries spaced 1, 2, 4 and 8 minutes apart up to a configured maximum" /></div>

So background tasks give you two things:

- **responsiveness**: the API call is not held up by an external service or heavy processing, and does not time out because of it;
- **retries** for work that is likely to fail now and then.

## What gets sent to the background

**Sending emails**, as above.

**Processing images and videos.** A user uploads an image and you resize it into several versions: small ones for phones, large ones for desktop screens, to suit the device and network.

**Generating reports.** A project management product sends daily, weekly or monthly reports: completed tasks, pending tasks, sprint status, built as HTML email or PDF. These run on a schedule, at midnight every day or every Sunday, using **cron jobs**. Libraries such as Celery and BullMQ support scheduled tasks.

**Push notifications**, the ones in your phone's notification panel, like a food app telling you the delivery partner has reached the restaurant. When you install an app, your device is registered with the operating system's **push notification service** (Apple and Google each run one), and the app's backend stores that device code. To notify you, the backend does not contact your phone. It calls Apple or Google, and their service delivers it. Another external API call, so it goes in the background.

## How a task queue works

A **task queue** is a system for managing and distributing background jobs. It is the machinery that lets you hand work to a separate process reliably. It has three parts.

**Producer.** Your application code. It creates the task, puts in everything the worker will need (the user's ID, name and email; the image to process; the data for the report), **serialises** it, and pushes it onto the queue. Pushing is called **enqueuing**.

**Broker.** The queue itself. It holds tasks until a worker is ready. Technologies used here include **RabbitMQ**, **Redis** (the video names its publish/subscribe module) and **Amazon SQS**, AWS's managed queue, a good option when you don't want to run it yourself and need to scale.

**Consumer**, or worker. It runs in a separate process or thread, possibly from the same codebase, possibly a different one. It watches the queue, takes a task off (**dequeuing**), and runs the **handler** you registered for that kind of task, which is essentially the same function you would have run synchronously.

<div class="prose-diagram"><img src="./images/14-queue.svg" alt="From the video: the producer serialises a task and enqueues it into the broker; a consumer dequeues it, runs the handler and sends back an acknowledgement" /></div>

In short, it is a **to-do list for your backend**: the application adds items and workers tick them off one by one. You can have different queues (email, in-app notifications, mobile push), with different workers configured to read from each.

A task, serialised, might look like this (my example, not from the video):

```json
{
  "type": "email.verification",
  "userId": "8c1f0b2e",
  "to": "asha@example.com",
  "firstName": "Asha",
  "code": "481526"
}
```

<div class="prose-diagram"><img src="./images/14-kitchen-analogy.svg" alt="My analogy: a waiter pins an order to the kitchen rail and goes back to the floor while cooks take orders off the rail" /></div>

### Acknowledgements and the visibility timeout

When a worker finishes, it sends an **acknowledgement** (ack) back to the queue: this one succeeded, remove it. It also reports failures, so the queue can schedule a retry.

But what if the worker takes a task and then crashes, or hangs on an external service, and never says anything? The **visibility timeout** covers this. It is how long a task is considered **in progress** after a worker takes it. If no ack arrives in that time, the queue **makes the task available to other workers**, so it is not lost.

<div class="prose-diagram"><img src="./images/14-visibility.svg" alt="From the video: worker A takes a task and crashes; when the visibility timeout passes with no acknowledgement, the queue hands the task to worker B" /></div>

> [!WARNING]
> Plain Redis publish/subscribe is a poor task queue. A message published while no subscriber is listening is gone, and there are no acks or retries. The Redis-backed libraries build real queues out of Redis lists, sorted sets or streams. "Visibility timeout" is SQS's name; RabbitMQ and BullMQ get the same protection in their own ways (redelivering when a worker's connection drops, or when its lock expires). SQS queues also live in one AWS region; it does not spread one queue across the world by itself.

> [!NOTE]
> My addition: there is a gap the sign-up flow hides. The server saves the user and then enqueues the email, which are two separate systems. If it dies between the two steps, the user exists and no email is ever queued. The usual cure is the **transactional outbox**: write the task into a table in the same database transaction as the user, and have a separate process move it to the queue.

Next: [14.1](./14.1-kinds-of-tasks-and-design.md), the kinds of task and how to design them.
