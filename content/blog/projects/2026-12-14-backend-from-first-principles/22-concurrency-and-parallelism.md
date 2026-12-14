---
title: 22. Concurrency and parallelism
---

*Video: [22. Concurrency & Parallelism: IO Bound vs CPU Bound](https://www.youtube.com/watch?v=bs9MEYRTA30) (88 min)*

Every backend you will ever build has one requirement in common: **it has to handle multiple things at once**. If a web server could process only one request at a time, the other thousand users sending requests would have to wait, or be told the server is busy. No production application can work like that.

How your operating system does multiple things at once, and how Node.js, Python, Rust or Go let you express that wish, shapes your **mental model** of your application. This chapter has nothing to paste into your code. What it gives you is an idea of how your backend processes its requests, which helps with debugging, structuring code and the bigger architectural decisions.

Most of us learn `async` and `await` and threads from a language's documentation: use these and things run "together". It works, and you can go a long way without knowing what those keywords do mechanically. This is the chapter that goes one step under them.

- [Threads](./22.1-threads.md): what the OS gives you, and what it costs
- [Event loops and goroutines](./22.2-event-loops-and-goroutines.md): callbacks, `async`/`await`, virtual threads
- [Race conditions](./22.3-race-conditions.md): what goes wrong with shared state

## Where the time goes

Start with the everyday case. A browser sends a request to our server. It passes through the routing, handler, service and repository layers. To answer it we need the database: make a query, wait while the database does its own processing, send the response back.

How long is that wait, for a very simple query?

| Where the database is | Time |
|---|---|
| local network, or localhost | about 1 to 2 ms |
| production, a different **availability zone** | about 20 to 30 ms |
| a different, far-away **region** | about 90 to 100 ms |

And the question this chapter answers: **during those 2, 30 or 100 milliseconds, what is our server doing?**

If it processes **synchronously**, line by line with no concurrency at all, the answer is **nothing**. The CPU is completely **idle** while it waits for network packets from the database.

To put a number on the waste: a modern CPU executes roughly **3 billion instructions per second**, which is 3 million per millisecond. In a 100 ms wait it could have executed **300 million instructions**. Handling one request at a time, it executed zero.

<div class="prose-diagram">
  <img src="./images/22-idle.svg" alt="From the video: waiting 2, 30 or 100 milliseconds for a database, and the instructions the CPU could have run in that time" />
</div>

A typical mid-to-complex API call makes it worse. It has three to five database queries, plus one or two other external services: sending an email, reading or writing **Redis**. Say five network operations at an average of 50 ms each: **250 ms waiting**. The actual CPU work might be **10 ms**. So the machine's resources sat idle about **95%** of the time.

<div class="prose-diagram">
  <img src="./images/22-io-share.svg" alt="From the video: an API call with 10 milliseconds of CPU work and 250 milliseconds of waiting for the network" />
</div>

All of this is **I/O**, input/output: talking to the network, reading and writing files (temporary files, uploads, downloads), standard input and output, external APIs, the database. In a typical backend application, **more than 70%** of the time goes on I/O. **Concurrency** is the mechanism that lets the CPU and memory do other things during that time.

> [!NOTE]
> "3 billion instructions per second" is a round figure, about one instruction per clock tick of one core. Real cores often retire several per tick, so the waste is, if anything, larger. And the idle part is mainly the CPU: the memory holding the waiting request is still in use.

## Concurrency is not parallelism

The two are often confused, for good reasons.

A program is **parallel** when it executes multiple instructions **at the same moment**. That needs **hardware support**: at least two CPU cores, because here we treat one core as executing one instruction at a time.

**Concurrency** also means doing multiple things, but it can be had with **a single core**. It is mainly about **structuring** the program so that it can **start, pause and resume** many pieces of work. It feels like several things happen at once, although at any one moment the core is doing only one of them.

> Parallelism is about **doing** multiple things at once. Concurrency is about **dealing with** multiple things at once.

> [!NOTE]
> "One instruction per core at a time" is the model to think with. Real cores overlap instructions internally, and many run two hardware threads (SMT, or hyper-threading). Neither changes the distinction.

<div class="prose-diagram">
  <img src="./images/22-waiter.svg" alt="My analogy: one waiter handling several tables by not waiting at the kitchen, against hiring a second waiter" />
</div>

### On one core

Two requests, A and B, arrive at the same time. One CPU core.

1. **0 to 5 ms:** A gets the CPU for validation, routing, JSON deserialisation. B waits.
2. At 5 ms A sends a database query. It no longer needs the CPU, it needs a network response.
3. The scheduler (the operating system's, or the language runtime's) gives the CPU to **B**.
4. **5 to 15 ms:** B does its processing, which happens to be heavier (some validation, a long loop). Then B also queries the database and starts waiting, until about 50 ms.
5. At **40 ms** A's database answers. That does not mean A gets the CPU at that instant: the scheduling logic has its say. A gets it at **50 ms**, filters some values and responds.
6. B's response has arrived too, so B does its last bit of work and responds.

<div class="prose-diagram">
  <img src="./images/22-one-core.svg" alt="From the video: a timeline of requests A and B taking turns on one CPU core while each waits for the database" />
</div>

While A had the CPU, B waited. Only once A was suspended, waiting on the network, did B get it. With one core, **no CPU time was wasted on waiting**.

This is oversimplified to two requests. A real server is also writing logs to standard output (I/O), sending telemetry (external API calls), running background jobs and a hundred other things. The CPU is divided among all of them: whatever needs a response waits, and the CPU jumps to whatever has work to do.

From the client's side both requests are **in progress**: B has not failed or been refused. Zoom into any one time slice, though, and only one of them is being executed. That is concurrency.

> [!NOTE]
> The 10 ms gap between 40 and 50 is drawn to make a point. With an idle core, a real scheduler wakes a ready task within microseconds. Delays like that appear when the CPU is already busy.

### On two cores

A arrives and gets a core. B arrives and, since another core is free, starts immediately. Both are in progress, and now in the same time window **both are executing**. That is parallelism.

<div class="prose-diagram">
  <img src="./images/22-two-cores.svg" alt="From the video: the same two requests running on two CPU cores at the same time" />
</div>

## I/O-bound and CPU-bound

Why care? Because of what a request spends its life doing.

- **I/O-bound** work waits for an external resource instead of computing: the database, the file system, logging, standard input and output. Send a request, wait for the response.
- **CPU-bound** work is actual computation: going through the bytes of a JSON body, comparing values, adding things up. It burns CPU cycles.

Most backend applications are **I/O-bound**.

**For I/O-bound work, concurrency is mandatory.** Without it you waste 95% of your resources. Whether the machine has one core or eight, the bottleneck is I/O.

Validation and JSON deserialisation are CPU-bound, but light: usually done in a millisecond or two. The **heavy** CPU-bound work is things like:

- **image processing** and graphics, with their large matrix multiplications
- **encryption**, such as verifying a JWT in authentication middleware
- video encoding, animation rendering, machine learning workloads

**For CPU-bound work, parallelism is what helps**: you want those instructions finished as fast as possible, and several cores beat taking turns on one.

A backend needs both: concurrency for the database connections, API calls, files, logging and background jobs; parallelism for the heavy computation. Unless you are doing something niche like video encoding, expect to be I/O-bound.

> [!NOTE]
> Checking a JWT's signature is real computation, but a single check is normally well under a millisecond (RSA and elliptic-curve checks cost more than HMAC). A deliberately slow **password hash** such as bcrypt or Argon2 is the CPU-heavy operation you are more likely to meet in authentication.

I tried both on a 20-thread machine with Go 1.27:

```text
10000 waits of 50 ms, each in its own goroutine     68 ms in total
8 hashing jobs, 1 thread running Go code           6.4 s
8 hashing jobs, 20 threads running Go code         1.5 s
```

Ten thousand waits overlapped almost completely. The computation only got faster when it had more cores.

## Two building blocks

How does a computer actually do multiple things at once? Mostly two ways: **threads** and **event loops**. Go's goroutines, JavaScript's `async`/`await`, Java's virtual threads: these concurrency primitives are built on one or the other (or both). Not necessarily by using them directly, but that is what it boils down to.

## Recap

- A server that handles one request at a time sits idle while it waits.
- Backends spend most of a request on **I/O**, more than 70% of the time typically.
- **Concurrency**: dealing with many things, possible on one core. **Parallelism**: doing many things, needs more than one.
- **I/O-bound** work needs concurrency. **CPU-bound** work needs parallelism.
