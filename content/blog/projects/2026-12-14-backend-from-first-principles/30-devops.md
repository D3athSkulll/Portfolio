---
title: "30. DevOps for backend engineers"
---

*Video: [30. DevOps for backend engineers](https://www.youtube.com/watch?v=_E8X5RIJfQ4) (108 min)*

## What is left

Everything we have learned and built in this playlist (requests coming in, handlers running, the database answering) runs on **our machine**, serving on `localhost`. **No user can reach it.**

So two questions:

1. How does the code on our laptop become reachable over the internet?
2. How does it **stay alive** while we push changes every day?

The whole journey, **from a commit to a running service on the internet**, is what people call **DevOps**: **dev**elopment + **op**eration**s**.

<div class="prose-diagram">
  <img src="./images/30-journey.svg" alt="From the video: commit, build and test, image in a registry, deploy, users on the internet" />
</div>

On the way we will see what a build is, how a container works down to the system calls, how to run a fleet of machines, how a change reaches the live server with **no human involvement** and **no downtime**, and how to describe infrastructure in files.

## Two teams and a wall

In mid-size and big companies (not a startup of two or three people) there were traditionally two teams:

| | Development | Operations |
|---|---|---|
| Who | back end, front end, testing: everyone who writes code | the people who run the infrastructure |
| Job | build features | set up servers, watch for downtime and alerts |
| Measured by | how fast features reach production | how **rarely** production goes down |
| Wants | as many deploys as possible | as **few** deploys as possible |

Why would operations want few deploys? Every deploy is a chance of interfering with the infrastructure and **adding entropy**. That is a **conflict of interest** built into the way the two are judged.

<div class="prose-diagram">
  <img src="./images/30-wall.svg" alt="From the video: development and operations on two sides of a wall, each blaming the other" />
</div>

When production broke, developers said *"it is not our code, it is the machines"*, and operations said *"it is not the machines, it is your code"*. Releases slowed to once a week or once in two weeks, because everybody had to be on the same page first.

## The DevOps movement

People looked for solutions, did them at scale and documented them, and that collection became the **DevOps movement**: a set of ideas to streamline development and deployment.

- **Infrastructure as code**, instead of a person configuring a server by hand from scratch every time.
- All code in shared **version control** (Git), with the **infrastructure configuration** next to it.
- **One command to build**, **one command to deploy**, not a many-step procedure.
- **Feature flags**: switch features on and off from one central place (a database or an edge cache) without deploying.
- **Shared observability**: logs, alerts, CPU and memory are not only for operations. Developers watch them too, to see how their code behaves in production.

The pattern in all of them: **make deployment as small, cheap and boring as possible.** One command, one button, one merge into a branch, something that takes seconds to start, instead of a 2 to 3 hour ritual of checking places and configuring servers. Then nobody hesitates to deploy several times a day.

## DORA: four numbers

The **DORA** team has surveyed tens of thousands of teams over many years and measures DevOps practice with four numbers.

| | Metric | Question | His example |
|---|---|---|---|
| Speed | **Change lead time** | how long from commit to live in production? | merged at 9:00, users see it at 11:00: **2 hours** |
| Speed | **Deployment frequency** | how often do you deploy? | |
| Stability | **Change failure rate** | what share of deploys cause a failure? | 4 bad out of 100: **4%** |
| Stability | **Failed deployment recovery time** | how long to recover from one? | |

The 2024 table that is on screen:

| Group | Lead time | Deploys | Change failure rate | Recovery | Share of respondents |
|---|---|---|---|---|---|
| Elite | under a day | on demand, many per day | 5% | under an hour | 19% |
| High | a day to a week | daily to weekly | 20% | under a day | 22% |
| Medium | a week to a month | weekly to monthly | 10% | under a day | 35% |
| Low | a month to six months | monthly to half-yearly | 40% | a week to a month | 25% |

He reads out the two ends: about **20%** of teams deploy on demand, fail on about 5% and recover within an hour; the bottom group deploys once every one to six months, fails about **40%** of the time and needs a week to recover.

> [!NOTE]
> My reading of the same table: the middle rows are not in a straight line. "High" has a **worse** failure rate (20%) than "Medium" (10%). The claim that holds clearly is at the two ends.

## Speed and stability are not a trade-off

Operations hesitated because more deploys meant more entropy and more bugs. Yet the group that **deployed more often was also the more stable one**. You do not have to give up one to get the other. Why?

<div class="prose-diagram">
  <img src="./images/30-batch.svg" alt="From the video: a monthly deploy carries about 200 commits, while one deploy per commit points straight at the cause" />
</div>

**Deploying monthly:** one release holds a month of work from 10 to 20 people, around 200 commits. Something will break, because no software is faultless. Which commit did it? Finding it can take almost a day. Then the fix is **another big deploy**.

**Deploying every commit:** each deploy is one change from one person, written an hour or a day ago. When it breaks you know which change did it, and **it is still fresh in the author's head**, so the fix is quick. After a month you have mostly forgotten what you built.

> **The rule of thumb:** deploy as **often** as possible, and make each deploy as **small** as possible.

## Continuous integration

Now from the bottom, starting where a change leaves your laptop.

**Continuous integration (CI):** every developer merges their work into **one shared branch at least once a day**, and every merge is checked by an **automated build** that runs all the tests of the whole application.

> [!NOTE]
> People say "CI" and mean the server that runs tests on push. Strictly, **CI is a practice** and the server is the tool that referees it. It can check a merge, but it **cannot make people merge**.

**Why at least once a day?** Two engineers work on feature branches for three weeks. By then the two have drifted so far that resolving the conflicts takes **hours**, carefully, so nothing breaks. With daily merges you only compare a day of work against the shared main line. Even if ten engineers pushed that day, everyone remembers what they did and a conflict takes **minutes**.

## Which branching model?

A hotly debated question. The famous one (**git-flow**) has `develop`, release branches, hotfix branches and `main`, where finished releases land. It is still very common.

Its **own author**, ten years after publishing it, wrote that **web applications that ship continuously should use something simpler**. It was built for software that ships **versions to customers who install them** (desktop, mobile), where you support version 2 while building version 3. A back end has **one version in production**: the latest.

The modern choice is **trunk-based development**:

- one `main` branch,
- short **feature branches** that live a day or two,
- deleted once merged,
- releases made from `main`.

<div class="prose-diagram">
  <img src="./images/30-trunk.svg" alt="From the video: a three-week branch drifts far from main, while daily short branches stay close" />
</div>

**"My feature takes three weeks."** Merge it in pieces within a day or two anyway, and keep it behind a **feature flag**: it is deployed to production but users cannot reach it.

> [!NOTE]
> My analogy: git-flow is a **printed textbook** with editions, where the old edition still needs corrections. A web back end is a **shared online document**: there is only the current page.

## Recap

- DevOps is the path from a commit to a running service that stays up.
- Two teams judged by opposite things fought over how often to deploy.
- DORA: lead time, deployment frequency, change failure rate, recovery time.
- Small, frequent deploys are both faster **and** safer.
- CI: merge to one branch at least daily, tested automatically. Prefer short branches and feature flags.

Next: [build and pipeline](./30.1-build-and-pipeline.md)
