---
title: 21. Performance, measured
---

*Video: [21.1. Backend Scaling and Performance Engineering, Part 1](https://www.youtube.com/watch?v=z7kt_p44rjs) (108 min)*

Scaling and performance are two very widely used buzzwords, and equally important concepts. They mean something different for a browser front end and for infrastructure; here they are cut down to what matters in **backend engineering**. The goal is not a list of scaling techniques but a way of thinking: how systems behave **under load**, where **bottlenecks** hide, and how to think clearly when everything seems to be falling apart.

This chapter is the measuring. The rest is what you do about it:

- [The database](./21.1-database-performance.md): N+1 queries, indexes and connections
- [Caching](./21.2-caching-for-performance.md): invalidation, patterns and hit rate
- [Scaling up and out](./21.3-vertical-and-horizontal.md)

And part 2 of the video:

- [Statelessness and load balancing](./21.4-statelessness-and-load-balancing.md)
- [Scaling the database](./21.5-scaling-the-database.md): replicas and shards
- [CDNs and edge computing](./21.6-cdn-and-edge-computing.md)
- [Asynchronous work and microservices](./21.7-async-and-microservices.md)
- [Serverless, and how to think about scaling](./21.8-serverless-and-mental-models.md)

## Latency

What do we mean when we say a system is **fast**? A user clicks a button. The browser sends a request across the internet to our server. The server processes it, most likely talks to the database, maybe calls another API (an email service, say), and sends back a response, typically JSON. The browser parses it and renders a couple of cards.

The time from the click to the cards on screen is **latency**.

<div class="prose-diagram">
  <img src="./images/21-request.svg" alt="From the video: a click travels to the server, which uses the database and other APIs, and the response travels back to be rendered" />
</div>

It is one of the most fundamental ideas in performance, and it is what users feel. When someone says your app is slow, they are talking about latency, whether or not they know the word.

Latency is **not a single number**. One request takes 50 ms and the next takes 200 ms. Real traffic is never as predictable as a whiteboard: perhaps the fast one hit a **cache** (a CDN, or an in-memory store such as Redis) while the slow one went all the way to the database. Or the fast one arrived when the server was idle, and the slow one arrived while 50 others were being processed.

## Why averages mislead

The average of 50 and 200 is 125. Does that tell you anything? Averages are very useful statistics elsewhere, but for performance they hide the thing that matters, the **variation**.

Measure 1,000 requests and get an average of about 100 ms. Behind it, 99% finished in 50 ms and **1% took 5 seconds**. That 1% are real people having a terrible time. At 1 million requests a day it is **10,000 requests** waiting 5 seconds, staring at a loader, while the average tells you everything is fine.

<div class="prose-diagram">
  <img src="./images/21-percentiles.svg" alt="My addition: 990 fast requests and 10 very slow ones give an average of about 100 milliseconds, which describes neither group" />
</div>

## Percentiles: P50, P90, P99

So instead of averages we talk about **percentiles**. Before understanding how a thing works, learn its **lingo**, so you can follow the opinions spread across that ecosystem.

| Term | Example | Meaning |
| --- | --- | --- |
| **P50** | 400 ms | half the requests are at or under 400 ms; half are slower |
| **P90** | 900 ms | 90% are at or under 900 ms; **10% are slower** |
| **P99** | 2 s | 99% are under 2 s; **1% take 2 s or more** |

The quick way to read them: subtract from 100, and that is the share that gets this latency or worse.

> [!NOTE]
> A percentile counts **requests**, not users. A user who makes 100 requests in a session will probably hit your P99 at least once, so the slow tail touches far more than 1% of people.

Backend engineers focus heavily on **P95 and P99**, and not only out of concern for unhappy users. The slowest requests are usually the ones doing the **most complex work**: the heaviest business logic and queries, the external service calls, the emails, the waits on webhooks. And the people making them are often your **most valuable customers**: someone making a payment or a purchase generates more complex queries than someone just browsing.

## Throughput

**Latency** is how long one request takes. **Throughput** is how many requests the system handles in a given period, usually **requests per second** or per minute.

You can have impressive latency, 150 ms at 10 requests per second, and then watch it become 2 seconds at 1,000 requests per second. That is why the two belong together, and together they answer very practical questions:

- Can we handle the **Black Friday** rush?
- Can we survive the traffic from an email campaign, or from being mentioned on a popular podcast or blog?
- How many concurrent users can we support before we need more resources?

As throughput rises, latency rises too: slowly at first, then **dramatically**.

## Utilization and the latency curve

### The ice cream shop

It is Sunday evening and the shop is empty. You walk in, ask for an ice cream, pay and get it at once. **Low utilization, low latency**: the person behind the counter is not working hard, and you are served immediately.

Now it is Tuesday lunchtime and there is a huge queue. The person behind the counter works at **exactly the same speed**, 2 minutes per ice cream. You still wait much longer, because everyone ahead of you has to be served first.

<div class="prose-diagram">
  <img src="./images/21-icecream.svg" alt="From the video: the same ice cream takes 2 minutes to make, but a queue makes the wait far longer" />
</div>

Your servers behave the same way. When CPU and memory are mostly free, a request is processed and answered immediately. As requests pile up, each one waits for those ahead of it and a **queue** forms. The higher the utilization, the longer the queue and the longer the wait.

**Utilization** is the percentage of the system's capacity that is currently in use. At 0% it is idle. At 100% it is maxed out, can do nothing else and is on the brink of collapse.

### The counter-intuitive curve

We expect latency to grow in a straight line with utilization. It does not. Approaching 100% it shoots upwards. This is one of the most important things to carry in your head about performance.

<div class="prose-diagram">
  <img src="./images/21-curve.svg" alt="From the video, with my numbers: latency stays low at moderate utilization and rises very steeply near 100 percent" />
</div>

> [!NOTE]
> He calls the growth "exponential". The textbook queueing model gives something slightly different in form: for one server with randomly arriving work, the time in the system is the work time divided by (1 − utilization). That doubles at 50%, is five times at 80%, ten times at 90% and **a hundred times at 99%**. The practical lesson is the same.

### The highway

On a highway at **50%** capacity there is room to overtake, traffic flows and everyone arrives predictably. At **80%** you notice slowdowns, because changing lanes takes thought. At **90%** it becomes unpredictable: sometimes the gaps line up and it flows, sometimes one impatient driver jams it, and every brake or merge sends a ripple backwards. At **100%** there is a car in every spot and nothing moves.

### Keep headroom

The realisation every backend engineer has to reach: **you cannot run a system at 100% utilization and expect it to perform.** You need **headroom**. Most production systems run at **60 to 80%** and keep the rest as a buffer.

The second reason is that traffic is not a metronome. It comes in **bursts**: many requests in one minute, none in the next, a thousand half an hour later. Even with average load at 40 or 50%, a burst can push you past 100% instantly, and without the buffer the system falls over.

## Find the bottleneck: measure, do not guess

"The system is slow" means that **something specific** is causing the slowness. Finding it is **identifying the bottleneck**. It sounds obvious, and in practice it is the step we skip. We jump to the by-the-book answers: add caching; upgrade Postgres 16 to 18; upgrade the packages; add more servers. Sometimes we get lucky. More often we spend days or weeks solving a problem we do not have, while the real one is still there.

### A story

`GET /products/:productId` is slow. The first thought, mine too, is that the database is the problem, because the database is always the problem. We spend a week adding Redis caching and deploy it. **The API is still slow.**

So we add timing logs and find:

| Step | Time |
| --- | --- |
| Database query | 10 ms |
| The new Redis cache | 5 ms |
| A logging call to a remote logging service | about 500 ms |

The logging was **synchronous**: the request stopped, sent the log over the network, waited, and only then carried on. The database was never the problem. We added a cache because that is what we had learned to do when something is slow.

The same applies to other quiet culprits: a slow **JSON or XML serialization** step, or a response payload so large that **network transmission** dominates. **Without measuring, never guess** which part of the workflow is adding the milliseconds.

## Profiling

**Profiling** is measuring where your application actually spends its time. A profiler attaches to the running application and samples what it is doing while it serves requests.

The raw output is overwhelming, thousands of functions each with a fraction of the total, so it is drawn as a **flame graph**: each box is a function, the boxes above it are the functions it called (the **call stack**), and **wider means more time**. You can see where the time goes without reading the raw data.

> [!NOTE]
> In a classic flame graph the horizontal axis is **not** the passage of time: it is how large a share of the samples each stack took. The version with time running left to right is usually called a flame chart.

The first profile is surprising, because the bottleneck is rarely where you expect. You expect business logic and find JSON serialization; you expect the database and find an external API called in a loop.

In his experience profilers are weak at **I/O-bound** work (database queries, file handling, external API calls, everything that is waiting for input or output) and strongest at **CPU-bound** work, where the application is spending CPU cycles computing. Unless you do image processing or machine-learning style matrix work, a typical SaaS back end's performance problems are **I/O-bound**: the database, an external service, a queue.

> [!NOTE]
> That limit applies to **CPU** profilers. Wall-clock (off-CPU) profilers also record the time spent waiting.

## Distributed tracing

The other tool, which belongs to [observability](./18-logging-monitoring-observability.md), is **distributed tracing**. It follows one request through the system and records when it entered each component, when the database query started and ended, when each function and external call began and finished.

With tracing in place you see that a request to `/products/5` spent **2 ms** in your business logic and **800 ms** in the database query. Now you know where to work.

## Recap

- **Latency** is the whole time the user waits for one request; **throughput** is how many you handle per second.
- Averages hide the tail. Use **P50, P90/P95 and P99**.
- Latency climbs steeply as **utilization** approaches 100%, so keep headroom, often running at 60 to 80%, for traffic **bursts**.
- **Find the bottleneck before fixing it**: timing, profiling (flame graphs) and tracing.

</content>
