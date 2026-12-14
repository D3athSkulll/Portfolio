---
title: 17. Configuration management
---

*Video: [17. Production-grade Configuration Management](https://www.youtube.com/watch?v=GR9NtirPXyc) (36 min)*

## What configuration management is

By definition, **configuration management** is the systematic approach to **organising, storing, accessing and maintaining all the settings** of your backend application. "Settings" is the key word. Think of them as the **DNA of your application**: they decide how your code runs in different environments.

Say "configuration management" and most people picture database passwords, the connection URL, JWT secrets and the API keys of external services such as an email provider. That misses most of it. It is like saying a car is just the engine: the engine is definitely the most important part, but you are still missing the other 90%.

Configuration also covers how the application **starts up**, how it connects to external services, how it behaves in each environment, **what it logs** and where those logs go, where metrics are sent, and **which features are switched on**, for which users.

<div class="prose-diagram"><img src="./images/17-dna.svg" alt="From the video: the same application code behaves differently in development, staging and production because the configuration differs" /></div>

### An e-commerce example

Suppose you work on the back end of an e-commerce platform. Your configuration might hold:

| Setting | Example |
| --- | --- |
| Database connection | host, port, username, password, timeouts |
| Payment processor | your Stripe API keys |
| Feature flags | old checkout flow or new one, and for which users |
| Performance tuning | database connection pool size |
| Security settings | session timeout |
| Business rules | maximum order amount for a user |

These have very different characters:

- some are **sensitive** and leaking them would cause real loss;
- some are not secret but **control how the application behaves** while it runs;
- some change often, others once a month or once a quarter;
- some are the **same in every environment**, others differ between development, staging and production.

### Why it got harder: distributed systems

Modern back ends rarely run alone. They are part of a distributed system with databases, caches such as Redis, message queues, third-party integrations, authentication and email. Every one of those connection points needs configuration, not only for *how to connect* but for how to handle failures, tune performance and stay secure in each environment.

Without a dedicated strategy you end up with **configuration chaos**:

- hard-coded values scattered through the codebase;
- inconsistent behaviour across environments;
- security holes from exposed secrets;
- debugging that becomes a nightmare, because you cannot reproduce a problem when you do not know which setting caused it.

The stakes are higher on the back end. A misconfigured front end might show the wrong dialog or redirect to the wrong route. A misconfigured back end can **expose customer data, process payments incorrectly or bring down the whole platform**. And back ends run in very different places (cloud providers, on-premises servers, containers, serverless and edge functions), each with its own requirements.

## Types of configuration

Not all configuration is equal. The type decides where you store it, how you protect it and who may read it.

### 1. Application settings

The most common kind: log level, the **port** the app listens on, connection pool size, timeouts.

- **Timeouts.** If the server allows a request 60 seconds and your AI image generation takes about 80 on average, the request is dropped and the client gets a **504 timeout**.
- **Log level.** `debug` in development so you can tell logs apart while building; `info` in production so debug noise does not bury the valuable entries.
- **Port.** Usually `8080` locally; in production it depends on your setup, VPS or Kubernetes.
- **Pool size.** Most back ends use **connection pooling** to reuse database connections, and the maximum is configurable.

> [!NOTE]
> A small precision: `504 Gateway Timeout` is sent by a proxy or load balancer that gave up waiting for the server behind it. If your own application enforces the limit, the status is whatever your code or framework sends. Either way, work that takes 80 seconds usually belongs in a [background job](./14-background-jobs.md), not inside the request.

### 2. Database configuration

Host, port, username, password and database name, which together form the **connection URL**. Plus settings such as how long a query may run before timing out.

### 3. External services

An email provider (Mailchimp, Resend) gives you an API key to initialise its client. So does a payment processor (Stripe) or an authentication provider (Clerk). Each service brings its own configuration needs.

### 4. Feature flags

Flags let you **enable or disable features dynamically**. You build a new checkout flow that uses a different API, and you do not want to release it to everyone at once. You want to **A/B test** it, or show it only to a segment: on for users in the US, off for users in India.

> [!NOTE]
> My addition: a flag is only "dynamic" if it can change without restarting the app. An environment variable is read at start-up, so changing it means a redeploy. For flags you want to flip at runtime, or target at particular users, keep them in a database or a feature-flag service. Also delete flags once a rollout is finished, or the old branches pile up.

### 5. Everything else

- **Infrastructure** configuration, for DevOps.
- **Security** configuration: JWT secret, session secret.
- **Performance tuning**: for example, how many CPUs a Go program may use.
- **Business rules** that you want enforced in the application but **centralised** in one place.

## Where configuration is stored

The choice depends on security, speed and environment. You will meet four kinds of source.

<div class="prose-diagram"><img src="./images/17-sources.svg" alt="From the video: environment variables, files, key-value stores and cloud secret managers feed one loading step that applies a priority order, validates, and produces the runtime settings" /></div>

### 1. Environment variables

The most common. Locally you keep them in a `.env` file, and a library (the `dotenv` family) loads the file into the process environment so you do not have to `export` each one by hand. Environment variables are a feature of the **operating system**; the library only fills them in. Node, Python and Go all support this.

In a deployed environment such as Kubernetes, the platform sets them for you. A typical cloud workflow:

1. A deployment is triggered.
2. At one stage it **fetches the values** from a secrets service: HashiCorp Vault, AWS Parameter Store, Azure Key Vault or Google Secret Manager.
3. It loads them into the environment.
4. The application starts, reads them and behaves accordingly.

> [!WARNING]
> My addition: never commit a `.env` file. Add it to `.gitignore` and commit a `.env.example` with the variable **names** and dummy values. Environment variables can also leak: child processes inherit them, and crash reports or debug pages sometimes print the whole environment.

### 2. Files

JSON, **YAML** or **TOML**. YAML is popular, and one big drawback of JSON is that **it has no comments**, so you cannot leave knowledge for your team next to a setting.

Many open-source projects do this. The video opens two Go projects: **Authelia**, an authentication server, whose YAML holds the server, log level, storage, notification, identity and session settings; and **Apache Answer**, whose YAML sets the port, the database (SQLite for local use) and the Swagger UI options.

### 3. Key-value stores

Redis, or cloud-native tools such as **Consul** and **etcd**. Lightweight and simple compared with hierarchical configuration; they behave much like environment variables.

### 4. Cloud secret managers

HashiCorp Vault, AWS Parameter Store, Azure Key Vault and the rest. With Kubernetes, autoscaling and sometimes several cloud providers at once, keeping configuration **centralised** in one dedicated tool makes a lot of sense, especially with serious traffic.

### Hybrid strategies

Most real applications mix these. A loading step builds the runtime settings from several places with a **priority order** you choose: for example AWS Parameter Store first, then a `config.yaml`, then environment variables, conditionally on the environment.

> [!NOTE]
> Whatever order you pick, write it down in one place. A common convention is the reverse of the example above: defaults, then files, then environment variables **override** them, so that one deployment can change one value without editing a file.

## Why environments need different values

The application **code stays the same**; the configuration changes its behaviour. Each environment has its own priority:

| Environment | Number one priority |
| --- | --- |
| Development (your machine) | developer productivity and debugging |
| Test (for example, started by a GitHub Action) | automated validation and quality assurance |
| Staging | behaving as much like production as possible, so problems are found early |
| Production | reliability, security and performance |

The database pool size shows the trade-off:

| Environment | `max` pool size | Why |
| --- | --- | --- |
| Development | 10 | plenty for one developer on a capable laptop |
| Production | 50 | a large user base and traffic spikes |
| Staging | 2 | only developers and testers use it, and it saves cloud cost |

Staging should mirror production, but running an identical copy costs as much as production, which few teams want to pay. So you accept some delay there to save money.

> [!WARNING]
> My addition: every value that differs between staging and production is something staging cannot test. With a pool of 2, problems that appear only with 50 connections (for example, exceeding the database's connection limit across many app instances) will first show up in production. Cut cost with smaller machines and fewer replicas where you can, and keep behaviour-shaping settings close.

## Security

The points are obvious, but worth listing for completeness.

1. **Never hardcode secrets** in your codebase: the production database URL, the Clerk, email or payment API keys.
2. **Prefer a cloud secrets manager** (Vault, Parameter Store, Key Vault, Secret Manager). It is a good idea to over-engineer when it comes to security. These encrypt your secrets **at rest**, however they store them, and **in transit**, when you fetch them.
3. **Access control, by least privilege.** With a large team, decide who may see what. Front-end developers get only what the front end needs, such as the API URL and front-end integration keys. Back-end engineers get the database, Redis and Elasticsearch. Credentials for cloud instances such as EC2 go only to the DevOps team.
4. **Rotate periodically**: API keys, JWT secrets and other secrets, so that a leaked one does not stay useful for ever.

## Validate your configuration

> If you take one thing from this video: **always validate your configuration**, wherever it comes from.

Most of the time people load `.env` and just read `process.env.WHATEVER` when they need it. Instead, when the configuration is loaded, which is **before the application starts serving**, check all of it with a validation library: **Zod** in TypeScript, **go-playground/validator** in Go, or whatever your language offers. Decide which values are **mandatory**, which are optional, and what the defaults are.

The speaker says they learned this the hard way. A missing mandatory variable is not easy to spot, and the result is a production system that breaks or behaves strangely for no visible reason.

My addition, a complete loader with Zod:

```ts
import { z } from "zod";

const Env = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  STRIPE_API_KEY: z.string().min(1),
  NEW_CHECKOUT: z.stringbool().default(false),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    // Name the variables that are wrong. Never print their values.
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`invalid configuration\n${problems.join("\n")}`);
  }
  return parsed.data;
}
```

Three details matter here. Environment variables are always **strings**, so numbers need coercion. A boolean needs care, because the string `"false"` is truthy in JavaScript, which is why `stringbool` is used. And the process should **fail at start-up**, so a bad deployment never receives traffic.

## Recap

- Configuration is every setting that shapes how the app runs, not only secrets.
- Types: application, database, external services, feature flags, and infrastructure, security, performance and business-rule settings.
- Sources: environment variables, files, key-value stores, secret managers, usually combined with a priority order.
- Same code, different values per environment.
- No hardcoded secrets, encrypt, least privilege, rotate, and **validate at start-up**.
