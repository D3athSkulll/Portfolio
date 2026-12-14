---
title: 4. Why first principles
---

*Video: [Benefits of learning backend engineering from first principles](https://www.youtube.com/watch?v=6fqZs5Z3k9A) (10 min)*

Imagine you have just joined as a software engineer, perhaps a frontend developer by trade, and you are asked to fix a bug in the backend. It may be in a language you don't know. Even if you know it: where do you start, without getting lost?

Or you are asked to create an API from scratch. How do you form a mental map of the codebase, stick to its standards and not break anything? Or you write TypeScript or Go, and suddenly need Rust or Python. How do you get up to speed without wading through the docs of FastAPI, Pydantic, Axum, SQLAlchemy or Diesel? How do you carry what you know into a new place without reinventing the wheel?

This is where **first principles** pay off: breaking a complex system into its most basic, universal components.

> [!NOTE]
> "Principles" here does not mean a list of rules. It means the foundational building blocks that a codebase revolves around, however small or large: a generic map of backend territory that helps you find your way.

<div class="prose-diagram">
<img src="./images/04-map.svg" alt="My analogy: two cities with different street names but the same kinds of places, like two frameworks with the same building blocks" />
</div>

## Six payoffs

### 1. Seeing the big picture

Entering an existing codebase, you can mentally separate its parts and work on one in isolation. You can pick out the core logic, the routing layer, the database connections and the over-engineered bits, filter the noise, and change things with confidence.

Senior engineers and CTOs seem to glance at any codebase and know roughly where a bug lives. Brains are good at patterns, and they have absorbed these ones without trying. Why wait years, when you can practise the patterns deliberately from day one?

### 2. Faster onboarding

Once you understand how HTTP works, how databases talk to APIs and how requests flow through middleware, you can enter any language or framework and find your way. **The concepts come first; the syntax is secondary.** You become familiar with a codebase far faster than someone focused on syntax.

### 3. Much faster on new projects

The video says "10x". Starting from scratch, you already know what the system needs: how to structure routes, set up database connections, and handle caching, errors and logging, without copying a boilerplate tutorial or checking docs at every step.

### 4. Less syntax fatigue

A new language is tiring enough. It gets worse when you learn the syntax and don't know what to learn next, or how to use it on a real problem. That leads to frustration and burnout.

Take a Node.js developer moving to Rust. The obvious plan is to find a four or five hour end-to-end project at production quality. But Rust is younger here, and there are far fewer of those than for Node. So you know basic syntax and data structures, and can't see how to get from there to a real service.

With the principles, you don't need that one perfect tutorial:

<div class="prose-diagram">
<img src="./images/04-loop.svg" alt="From the video: take one component, recall the pattern, learn the Rust way to express it, repeat" />
</div>

1. Learn the basic syntax and start a project with the community's recommended layout.
2. Take **one** component, say validation. You already know what good validation looks like.
3. Look up how Rust does it, usually a library or a standard-library pattern.
4. Combine the two into a production-quality module.
5. Repeat for authentication, the REST layer, the repository pattern, handlers, logging, error handling.

In a few days you have a full production-quality codebase in the new language.

### 5. The right tool for the job

We stick labels on ourselves: "Node developer", "Ruby developer". Then a module arrives that needs very high concurrency or very low latency, and we reach for what we know.

Knowing the core problems (persistence, request handling, security, scaling) gives you the confidence to choose properly:

| Need | A tool that might fit |
|---|---|
| Caching | Redis |
| Relational data | PostgreSQL |
| Unstructured data | MongoDB |
| Real-time event streaming | Kafka |

The choice stops depending on your current stack.

### 6. More employable

Employers want engineers who think independently, can join any team and start contributing quickly. Knowledge that carries across languages makes you that person.

## The point

None of this needs years of experience. You can start now, by concentrating on the things that stay the same in every backend: routing, databases, authentication and the rest. Over time you build an internal compass, and an instinct for approaching unfamiliar code.

That is the difference between a developer of one framework and a software engineer. The map starts to be explored in the next video, with HTTP.
