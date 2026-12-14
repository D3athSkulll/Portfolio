---
title: 20. Backend security
---

*Video: [20. Backend Security: Everything You Need to Know](https://www.youtube.com/watch?v=xB1C1xZZW4k) (2 h 50 min)*

This chapter is long, like the video, so it is split into four:

1. **This page**: how to think like an attacker, and injection attacks.
2. [Authentication](./20.1-securing-authentication.md): password storage, sessions, cookies, JWTs, rate limiting.
3. [Authorization](./20.2-securing-authorization.md): object and function level access.
4. [The browser, misconfiguration and the mindset](./20.3-browser-attacks-and-mindset.md): XSS, CSRF, headers, layers of defence.

## What this video is for

Security is one of the most important things an engineer should know. Neglect it and the damage is destructive: to the business, to resources, and in the end to money.

It is also a huge field. There is **browser** security (cookies, local storage), **network** security (HTTPS, encryption), **server** security (the operating system your process runs in) and **backend** security (the vulnerabilities in the code you write). This chapter keeps to what matters for backend engineering.

The goal is not to teach a list of fancy techniques to install tomorrow. No application is ever truly secure, because libraries and languages keep changing. The goal is to **make you a little paranoid** about the code you write, so that security stays at the back of your head.

## Think like an attacker

Instead of memorising abstract vulnerabilities, learn how an attacker thinks. (The speaker says *attacker* and avoids *hacker*.) Attackers do not care which framework or language you used. They care about one question:

> **Where did the developer make an assumption?**

Every vulnerability here comes down to that. The developer assumed that:

- the input coming from the front end would be clean;
- users are who they say they are;
- requests come from *their* front end;
- nobody would open the network tab, look at the calls and change the parameters.

These feel reasonable under a deadline, especially in a startup, where you think along the **happy path**: users fill the form correctly and click the right buttons. Attackers poke at every boundary, try to break every input and guess every one of your assumptions. So every time you write code, ask: **what could go wrong here?**

## Injection attacks

Injection attacks have been around for decades, are still common, and share **one root cause**.

### Your application speaks several languages

Your back end talks to different systems in different languages:

- to the **database** in SQL;
- to the **browser** in HTML, CSS and JavaScript;
- to the **operating system** in shell commands.

Each has its own grammar, its own **special characters** and its own way of separating **commands** from **data**. Vulnerabilities appear when input written for one context **crosses the boundary** into another, where some of its characters mean something special.

<div class="prose-diagram"><img src="./images/20-languages.svg" alt="From the video: the back end speaks SQL to the database, HTML and JavaScript to the browser and shell to the operating system, and user input can cross into any of them" /></div>

## SQL injection

One of the most dangerous and common injection attacks.

### The setup

A login page takes an email and a password. The server asks the database for the user with that email, then checks the password. Suppose the developer builds the query by **concatenating strings**:

```js
const query = "select * from users where email = '" + email + "'";
```

On the happy path, `alice@gmail.com` gives exactly what you expect:

```sql
select * from users where email = 'alice@gmail.com'
```

### The attack

Instead of an email, the attacker types:

```text
' or '1'='1' --
```

and the database receives:

```sql
select * from users where email = '' or '1'='1' --'
```

Read it piece by piece:

| Piece | What it does |
| --- | --- |
| `'` (theirs) | closes the quote the server opened, giving `email = ''` |
| `or '1'='1'` | adds a condition that is **always true** |
| `--` | comments out the rest, including the server's closing quote, so there is no syntax error |

In English: give me the users whose email is empty (false), **or** where 1 equals 1 (true). One side of the `or` is true, so the whole condition is true, and the query is effectively `select * from users`. In the video's demo table this returns both Alice and Bob; I ran the same statements on PostgreSQL and got the same result.

<div class="prose-diagram"><img src="./images/20-sqli.svg" alt="From the video: with string concatenation the attacker's quote closes the string and the rest becomes SQL; with a parameterized query the whole input stays inside one value" /></div>

In a real `users` table this leaks hashed passwords, addresses and phone numbers.

### It gets worse

The attacker can end the statement and add their own:

```text
'; drop table users; --
```

```sql
select * from users where email = ''; drop table users; --'
```

That deletes the table. In the video, running it in the database client **TablePlus** does not drop anything: the client or driver blocks back-to-back statements. Many modern tools do, but an older driver may not, and then the table is gone.

> [!NOTE]
> Do not count on this. It depends on **how the query is sent**. In PostgreSQL, one plain query string **may contain several statements**; I checked, and a `drop table` placed after a `select` ran. It is the **parameterized** form that accepts only one statement.

A skilled attacker can also use `UNION` to pull data out of other tables such as payments, call database functions to read files from the server, and in some configurations run operating system commands.

### A second line of defence: least privilege

The account your application connects with should be allowed only **DML** (data manipulation: `select`, `insert`, `update`, `delete`) and not **DDL** (data definition: `create`, `alter`, `drop`).

> [!NOTE]
> In PostgreSQL, dropping a table is not a permission you grant; only the **owner** can. So let one role own the schema and run migrations, and let the application connect as a different role that is merely granted DML. When I tried the `drop` as such a role, the answer was `ERROR: must be owner of table users`. This limits the damage but does not stop an injected `delete` or a data leak.

### The root cause

In SQL, `'` delimits a string, `;` separates statements, `--` starts a comment, and words like `or`, `drop` and `where` are commands. By concatenating, you **trust that the input contains none of these**. That is impossible to promise, even for honest users: somebody named O'Brien will type a quote.

Injection is always this confusion between **code and data**: data gets treated as code.

### The fix: parameterized queries

Also called **prepared statements**. You send the database **two separate things**: the query with **slots**, and the values for the slots.

```js
await db.query("select * from users where email = $1", [email]);
```

The first argument contains no user data, only your tables, conditions and operations. The second carries the values. A **parameter** is an empty slot that will be filled with data, and whatever fills it is **purely data**. Give it the malicious string and the database simply looks for a user whose email is literally `' or '1'='1' --`. There is none, so it returns no rows. (Checked on PostgreSQL: zero rows.)

<div class="prose-diagram"><img src="./images/20-form.svg" alt="My analogy: concatenation is letting a customer write anywhere on your order to the kitchen, parameters are a printed form where their words can only go in the box" /></div>

Good **validation** should have rejected that string before it reached the query, since it does not look like an email. Parameterization is what protects you when validation is weak.

Every modern driver supports parameters, and ORMs use them by default. You are vulnerable only if you deliberately build raw strings yourself.

> [!WARNING]
> My addition: parameters stand for **values** only. You cannot pass a table name, a column name or `asc`/`desc` as `$1`. When the user chooses a sort column, map their choice to one of a fixed **allow-list** of names; never paste it in.

### "I use MongoDB, so I am safe"

No. MongoDB queries are JSON-like objects, and they can contain **operators** written as keys starting with `$`, such as `$ne` (not equal), `$gt` (greater than) and `$exists`. A normal query is "email equals this string". If the attacker controls the **structure** and not just the value, they can send an object instead:

```json
{ "email": "admin@shop.com", "password": { "$ne": null } }
```

Passing request JSON straight into a query does exactly this, so check that each field is the **type** you expect. (The example object is mine.)

## Command injection

The same idea aimed at the **operating system**. A web app lets users upload an image, and the server resizes or compresses it by running a command-line tool such as **FFmpeg**, with the user choosing the output file name:

```js
exec(`ffmpeg -i input.png -vf scale=120:220 ${outputName}`);
```

A normal name is fine. But suppose the name is:

```text
out.jpg; rm -rf /
```

The shell reads `;` as the end of one command and the start of another, and runs the second one: delete everything. Pipes (`|`) can redirect output into something worse, and `&` can leave a process running in the background as spyware. Every shell (`bash`, `zsh`, `fish`) has its own special characters and escapes for a determined attacker to explore.

### The fix: separate the command from its arguments

Node, Go and Python all offer functions that take the program as one parameter and the arguments as an **array**, and hand them to the process **without going through a shell**:

```js
execFile("ffmpeg", ["-i", "input.png", "-vf", "scale=120:220", outputName]);
```

The whole name, semicolon included, is now one literal argument.

> [!WARNING]
> My addition: no shell does not mean no risk. A name starting with `-` can be read by the program as an option, and `../../` can write outside the folder you meant. Generate the file name yourself and keep the user's name only as a label. And never run the app as root.

## The mental model for every injection

It applies to SQL, NoSQL, shell, HTML, LDAP, XML and anything else:

- user input must be treated **purely as data**, never as something to be executed or interpreted;
- use APIs that **separate structure from data**: parameterized queries, argument arrays;
- never mix user input with control syntax by concatenation or template strings;
- whenever you build a string that **another system will interpret** and it includes user input, stop and look for the parameterized alternative. There almost always is one.

## Recap

- The attacker's question is where you made an assumption.
- Injection happens when data crosses into another language and is read as code.
- SQL: parameterized queries, plus a low-privilege database role.
- Commands: argument arrays, no shell.

Next: [authentication](./20.1-securing-authentication.md).
