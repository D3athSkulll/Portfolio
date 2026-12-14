---
title: Backend from First Principles
date: 2026-12-14
slug: backend-from-first-principles
summary: Book-style study notes on Sriniously's "Backend from first principles" series, covering the concepts, examples and diagrams one video at a time.
tags: [backend, notes, systems]
draft: false
---

## About these notes

These are my study notes on [Backend from first principles](https://www.youtube.com/playlist?list=PLui3EUkuMTPgZcV0QhQrOcwMPcBCcd_Q1), a video series by **Sriniously**. The ideas, the order, the examples and the terminology are theirs. The wording is mine, and each chapter links to the video it comes from, so watch that too.

Three kinds of diagram appear here:

- **From the video**: redrawn from what is shown or described on screen.
- **My analogy**: a picture I added to make an idea easier to hold. It is not from the video, so blame me if it misleads.
- **My addition**: something I drew or worked out that goes beyond the video.

Boxes marked as notes or warnings often hold my own corrections and caveats.

## Chapters so far

1. [The roadmap](./01-roadmap.md)
2. [The path of a backend engineer](./02-the-path.md)
3. [What is a backend?](./03-what-is-a-backend.md)
4. [Why first principles](./04-why-first-principles.md)
5. [HTTP, where it all starts](./05-http.md)
    - [Methods and CORS](./05.1-methods-and-cors.md)
    - [Status codes](./05.2-status-codes.md)
    - [Caching, negotiation and large transfers](./05.3-caching-and-transfer.md)
6. [Routing](./06-routing.md)
7. [Serialization and deserialization](./07-serialization.md)
8. [Authentication and authorization](./08-authentication.md)
    - [Types of authentication](./08.1-types-of-authentication.md)
    - [OAuth 2.0 and OpenID Connect](./08.2-oauth-and-openid.md)
    - [Authorization, errors and timing](./08.3-authorization-and-security.md)
9. [Validations and transformations](./09-validations-and-transformations.md)
10. [Controllers, services, repositories and middlewares](./10-controllers-services-repositories.md)
11. [REST API design](./11-rest-api-design.md)
    - [Designing the CRUD API](./11.1-designing-the-crud-api.md)
    - [Custom actions and consistency](./11.2-custom-actions-and-consistency.md)
12. [Mastering databases with Postgres](./12-databases-with-postgres.md)
    - [Schema, migrations and seeding](./12.1-schema-and-migrations.md)
    - [Queries, indexes and triggers](./12.2-queries-indexes-triggers.md)
13. [Caching](./13-caching.md)
    - [Caching in the backend](./13.1-caching-in-the-backend.md)
14. [Task queues and background jobs](./14-background-jobs.md)
    - [Kinds of tasks and how to design them](./14.1-kinds-of-tasks-and-design.md)
15. [Full-text search](./15-full-text-search.md)
    - [Search in practice](./15.1-search-in-practice.md)
16. [Error handling and fault tolerance](./16-error-handling.md)
    - [Detecting and recovering from errors](./16.1-detecting-and-recovering.md)
    - [Global error handling and security](./16.2-global-error-handling.md)
17. [Configuration management](./17-configuration-management.md)
18. [Logging, monitoring and observability](./18-logging-monitoring-observability.md)
19. [Graceful shutdown](./19-graceful-shutdown.md)
20. [Backend security](./20-backend-security.md)
    - [Securing authentication](./20.1-securing-authentication.md)
    - [Securing authorization](./20.2-securing-authorization.md)
    - [The browser, misconfiguration and the mindset](./20.3-browser-attacks-and-mindset.md)
21. [Scaling and performance](./21-scaling-and-performance.md)
    - [Database performance](./21.1-database-performance.md)
    - [Caching](./21.2-caching-for-performance.md)
    - [Scaling up and scaling out](./21.3-vertical-and-horizontal.md)
    - [Statelessness and load balancing](./21.4-statelessness-and-load-balancing.md)
    - [Scaling the database](./21.5-scaling-the-database.md)
    - [CDNs and edge computing](./21.6-cdn-and-edge-computing.md)
    - [Asynchronous work and microservices](./21.7-async-and-microservices.md)
    - [Serverless and mental models](./21.8-serverless-and-mental-models.md)
22. [Concurrency and parallelism](./22-concurrency-and-parallelism.md)
    - [Threads](./22.1-threads.md)
    - [Event loops and goroutines](./22.2-event-loops-and-goroutines.md)
    - [Race conditions](./22.3-race-conditions.md)
23. [Object storage](./23-object-storage.md)
    - [Objects and keys](./23.1-objects-and-keys.md)
    - [Inside object storage](./23.2-inside-object-storage.md)
    - [Uploading files](./23.3-uploading-files.md)
24. [Large files and multipart uploads](./24-large-files.md)
    - [Downloads, ranges and cost](./24.1-downloads-and-cost.md)
25. [Real-time backends](./25-real-time.md)
    - [WebSockets](./25.1-websockets.md)
    - [Scaling real-time](./25.2-scaling-real-time.md)
26. [Testing for backend engineers](./26-testing.md)
    - [Test doubles](./26.1-test-doubles.md)
    - [Database, network and time](./26.2-database-network-time.md)
    - [TDD, coverage and code quality](./26.3-tdd-coverage-quality.md)
27. [The Twelve-Factor App](./27-twelve-factor.md)
    - [Factors 1 to 4](./27.1-code-deps-config.md)
    - [Factors 5 to 8](./27.2-build-run-scale.md)
    - [Factors 9 to 12](./27.3-disposability-parity-logs.md)
28. [OpenAPI](./28-openapi.md)
    - [Anatomy of a description](./28.1-anatomy-of-a-description.md)
    - [Code first, design first, and the pipeline](./28.2-design-first-pipeline.md)
29. [Webhooks](./29-webhooks.md)
    - [Proving who sent it](./29.1-proving-who-sent-it.md)
    - [Retries, order and load](./29.2-retries-order-and-load.md)
    - [Being the sender](./29.3-sending-webhooks.md)
    - [Notifications, not sync](./29.4-notifications-not-sync.md)
30. [DevOps for backend engineers](./30-devops.md)
    - [Build and pipeline](./30.1-build-and-pipeline.md)
    - [Containers, from the kernel up](./30.2-containers.md)
    - [Images, registries and runtimes](./30.3-images.md)
    - [One machine, then a few](./30.4-one-machine-to-a-few.md)
    - [Kubernetes](./30.5-kubernetes.md)
    - [Releasing safely, and infrastructure as code](./30.6-releasing.md)
    - [Operations: targets, pages and postmortems](./30.7-operations.md)

## Appendix

This part is mine, not from the series.

- [PostgreSQL and database reference](./90-postgresql-reference.md)
    - [Querying: clauses, joins, windows and more](./90.1-querying.md)
    - [Medium problems](./90.2-medium-problems.md)
    - [Hard problems](./90.3-hard-problems.md)

## Who this is for

You have written some code and perhaps built an API or two, but the backend still feels like a pile of framework features. The goal is to see the few ideas underneath, the ones that survive a change of language.
