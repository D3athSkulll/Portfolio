---
title: 27. The Twelve-Factor App
---

*Video: [27. The Twelve-Factor App](https://www.youtube.com/watch?v=2_fcv3-XfN4) (93 min)*

The series has prescribed a lot without defending it. Why does configuration go in **environment variables**? Why does the server **bind a port**, write logs to **standard output**, keep processes **stateless**, and lose nothing when killed?

Much of it comes from one document, the **Twelve-Factor App**, written around 2011 by people at **Heroku**, one of the first cloud platforms. It is a **contract between your application and the platform that runs it**: what must be true of your app so that any machine, platform or new teammate can run, scale and update it **without surprises**.

Docker, Kubernetes, Render, Railway, Fly, Cloud Run, App Runner, Vercel and Netlify all assume parts of it. Its rules are so ordinary now that people follow them without knowing the source. So this is partly history, and mostly a map of a contract you are already keeping.

- this page: where it came from
- [Factors 1 to 4](./27.1-code-deps-config.md): codebase, dependencies, config, backing services
- [Factors 5 to 8](./27.2-build-run-scale.md): build and run, processes, port binding, concurrency
- [Factors 9 to 12](./27.3-disposability-parity-logs.md): disposability, parity, logs, admin processes

<div class="prose-diagram">
  <img src="./images/27-lease.svg" alt="My analogy: the app as a tenant and the platform as a landlord" />
</div>

## Scope

It is about **software as a service**: web apps and APIs reached over a network, in any language, with any database or queue. Desktop and mobile software are out. It is not a list of everything good: **DRY** and **KISS** are not factors, and the project says they never will be, because the factors are about the **interface between app and platform**. Nor is this a chapter on Kubernetes or microservices.

## Why it needed writing

**Platform as a service** means you hand over code and the platform does the rest: building, environment, database connections, networking, until it is live on a domain. Heroku, about three years old then, watched huge numbers of apps in many languages being deployed, scaled and broken. Adam Wiggins, a co-founder, wrote up the patterns at [12factor.net](https://12factor.net).

Deploying at the time: rent a server, or own a machine in the office (AWS existed, but the cloud was not yet the default). Install the OS by hand, then the language runtime, database and libraries. Copy the app over, sometimes with **FTP**. Edit config files on the server over SSH.

Such a server is a **snowflake**: hand-built, unique and impossible to reproduce. If it died, you rebuilt it from memory. A new developer took days to get set up, and still did not match production: **"it works on my machine"**. Deploys meant freezing other work.

### Software erosion

The document's name for what happens to such an app: it **slowly stops working although nobody changed the code**.

- an OS patch arrives
- another app on the same server upgrades a shared library
- the one person who knew the setup leaves, having documented little of it

<div class="prose-diagram">
  <img src="./images/27-erosion.svg" alt="From the video: an untouched app worn down by patches, upgrades and departures" />
</div>

The twelve factors are **defences against erosion**.

## The rewrite

The text was frozen for years; its footer says last updated 2017, a tiny change. Meanwhile came containers, Kubernetes, serverless and managed cloud. In **November 2024** Heroku (now owned by Salesforce) **open-sourced** it: a public repository under neutral governance, with maintainers from other companies including AWS and Google.

The rewrite happens on a branch called `next`. It keeps the twelve names and one-line mottos but turns each factor into numbered principles, separating the timeless from the 2011-specific. When the video was recorded, the live site still showed the 2011 text and the rewrite was an **unmerged draft**. So each factor here is the 2011 text first, then what the draft changes.

## The contract on one page

| | Factor | The app | The platform |
|---|---|---|---|
| I | codebase | one repo, many deploys | runs any commit of it |
| II | dependencies | declares and isolates them | installs from the manifest |
| III | config | reads it from the environment | sets it per deploy |
| IV | backing services | reaches them by handle | attaches and detaches them |
| V | build, release, run | no code changes at run time | keeps a release ledger |
| VI | processes | stateless, shares nothing | may kill or move any process |
| VII | port binding | self-contained, binds a port | routes traffic to the port |
| VIII | concurrency | declares process types | maintains the formation |
| IX | disposability | fast start, clean `SIGTERM` | stops and starts at will |
| X | dev/prod parity | same services everywhere | same engine everywhere |
| XI | logs | events to standard output | collects and routes streams |
| XII | admin processes | chores ship with the code | runs them in the same environment |

Next: [factors 1 to 4](./27.1-code-deps-config.md).
