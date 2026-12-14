---
title: 13. Caching
---

*Video: [Caching, the secret behind it all](https://www.youtube.com/watch?v=estH64OkwxU) (1 h 4 min)*

In one sentence, **caching is a mechanism for decreasing the time and effort it takes to do some work**.

The more technical version: take some primary data, and keep a **subset** of it (not the whole thing) in a location that is faster and easier to access. Which subset you keep depends on how the data is used: how often, how likely it is to be needed again, how long it stays valid, and so on.

<div class="prose-diagram"><img src="./images/13-subset.svg" alt="From the video: a cache holds a subset of the primary data in a location that costs less time and effort to reach" /></div>

High performance applications, the ones that measure latency in two-digit milliseconds or microseconds, lean on this single technique very heavily. Three examples show why.

This chapter comes in two parts:

- this one: three examples, then caching at the network level (CDN and DNS);
- [13.1](./13.1-caching-in-the-backend.md): hardware, in-memory stores such as Redis, caching strategies, eviction and backend use cases.

## Example 1: Google search

When you search on Google, the query goes through a long and expensive pipeline that involves crawling, indexing and ranking billions of web pages. "Expensive" here means computationally expensive: a lot of CPU and memory.

Now take a query like *what is the weather today*. It is searched millions of times a day. Without caching, Google would recompute the result for every one of those searches: high latency for the user and a very high load on the servers.

So the search engine keeps results in a **distributed in-memory cache**. *Distributed* means the cache servers are spread around the world and not concentrated in one place.

1. A query arrives. The system first checks whether its result is in the cache.
2. If it is, that is a **cache hit**, and the result goes back immediately.
3. If it is not, that is a **cache miss**. The query goes through the full ranking workflow, and the result is **stored in the cache** on the way out, so the next person who asks gets it from there.

<div class="prose-diagram"><img src="./images/13-hit-miss.svg" alt="From the video: a request checks the cache; a hit returns at once, a miss runs the expensive work, stores the result and returns it" /></div>

## Example 2: Netflix

Netflix delivers movies, series and anime to millions of people all over the world. For each title it prepares several versions, a process called **encoding**: 1080p, 720p, 480p and so on. Depending on your device and network speed you get the one that suits you, so you don't waste bandwidth and the server sends no more than it has to.

But how do terabytes of video reach users on the other side of the planet with little buffering, without the original servers collapsing? The answer is a **CDN**, a **content delivery network**.

Netflix has **origin servers** somewhere, say in the US, holding the actual movies. It also places servers in many locations around the world, chosen by available infrastructure and network connectivity. These are **edge locations**. A user served from a nearby edge location sees much lower latency than one whose request has to travel to the origin: someone in the US would be fine, someone in India would suffer.

CDNs are very common. They deliver video, images and web pages, including static assets such as HTML, CSS and JavaScript. Platforms like Vercel have an edge network too: a request to your deployed front end is served from the region closest to the visitor.

Notice the definition again. Netflix does **not** copy its whole catalogue to every edge location. That would cost a great deal, and it would defeat the purpose, because cache storage is more expensive than ordinary disk storage. It runs analysis on what people in each region are watching, with trend detection and machine learning, to decide which subset is worth placing there.

## Example 3: trending topics on X

X (Twitter) finds **trending topics** by analysing millions of tweets. That takes a lot of data, heavy machine learning and a lot of hardware. If it ran that calculation each time someone opened the trending page, the servers would fall over in moments.

So it doesn't. A trend does not change from one second to the next: if a country is holding elections, that topic will trend for hours or days. It is therefore safe to cache. Every few minutes (a rough guess for the sake of the example, since the real schedule isn't public) the expensive computation runs, and the results go into an in-memory key-value store such as **Redis**. Every visitor reads from there, which is why the page appears instantly.

The same applies to other social platforms.

## The pattern

Two situations keep coming up, and both call for caching:

- you want to avoid doing **heavy computation** again and again;
- you want to avoid moving **large amounts of data** again and again, to a lot of users.

## Three levels of caching

Caching shows up everywhere, from hardware to browsers, and covering all of it would take far longer than one video. As a backend engineer you will mostly meet three levels:

1. **Network** level caching.
2. **Hardware** level caching.
3. **Software** level caching. It relies on hardware underneath; the name refers to the fact that you use it through a library or a piece of software.

## Network level: CDN

The two big network-level uses are CDNs and DNS.

A CDN caches content on servers that are geographically close to the end users. That is why you hear **edge nodes**, **edge servers** and **edge computing**: "edge" means "happening on a server close to you".

Here is the flow for a request for an image, a video or a web page.

**1. DNS lookup.** You enter a URL. The browser sends a DNS query to turn the domain name into an IP address.

**2. Routing to a PoP.** The CDN's DNS system routes the request to the nearest **PoP**, a **point of presence**. A PoP is simply a collection of edge servers in one region. The choice depends on things like the user's location and network conditions. A request from New York goes to a PoP near New York.

**3. Cache check.** An edge server in that PoP looks for the content.

- **Cache hit**: it sends it to the user. This is the happy path.
- **Cache miss**: the edge server fetches it from the **origin server**, which holds every resource (say in the US, while the user is in India), and serves it to the user.

**4. TTL.** A CDN keeps each item for a set **time to live**. After that, the next request fetches a fresh copy from the origin and gives it a new TTL, so users don't get an outdated version for ever.

<div class="prose-diagram"><img src="./images/13-cdn.svg" alt="From the video: DNS routes the user to the nearest point of presence; an edge server answers from its cache, or fetches from the origin on a miss" /></div>

> [!NOTE]
> The video suggests that on a poor connection, the CDN's DNS might send you to a PoP holding only lower-quality copies. That isn't how video quality is usually chosen. The player downloads the video in short segments and picks a quality for each one based on how fast the last ones arrived (**adaptive bitrate streaming**). DNS or anycast routing picks a good server; the player picks the resolution.

The HTTP side of this, `Cache-Control`, `ETag` and `304 Not Modified`, is in [5.3](./05.3-caching-and-transfer.md).

## Network level: DNS

DNS lookups happen for billions of users at once, so DNS caches heavily to keep them quick. Say you type `example.com` and press Enter. Looking only at the DNS part:

**1. Query the recursive resolver.** Your device sends the query to a **recursive resolver**. This is usually run by your **ISP** (internet service provider, the company you buy your connection from: Jio, ACT or Airtel in India, for example), or it can be a public one from Google or Cloudflare.

**2. Resolver cache.** The resolver first checks its own local cache. On a **hit** it returns the IP address immediately. On a **miss** it has to go looking.

**3. Root server.** It asks a **root server**. The root doesn't know the address of `example.com`, but it knows where the **top-level domain (TLD)** servers are (`.com`, `.co`, `.in` and so on), and refers the resolver to the one for `.com`.

**4. TLD server.** The `.com` server doesn't know the address either. It refers the resolver to the **authoritative name server** for `example.com`.

**5. Authoritative name server.** This one actually has the IP address. The resolver takes it and returns it to you.

It is called *recursive* because the resolver keeps digging, server after server, until it has the answer.

<div class="prose-diagram"><img src="./images/13-dns.svg" alt="From the video: a DNS lookup passes the browser and operating system caches to the recursive resolver, which asks the root, TLD and authoritative servers" /></div>

All that work is worth doing only once in a while, so there are caches at several layers:

- the **operating system** (Windows, macOS, Linux) keeps a local DNS cache;
- the **browser** (Chrome, Firefox) keeps its own;
- the **recursive resolver** keeps one, and can skip the trip to the other servers;
- some **authoritative name servers** cache too.

> [!NOTE]
> Two details, from me. The video describes the operating system's cache as being checked before the browser's; it is normally the other way round, since the request starts in the browser, which checks its own cache before asking the operating system. And "13 or 14 root servers": there are 13 named root server addresses (A to M), each served by many machines around the world.

Next: [13.1](./13.1-caching-in-the-backend.md), from hardware up to Redis.
