---
title: 8. Authentication and authorization
---

*Video: [Authentication and authorization for backend engineers](https://www.youtube.com/watch?v=A95rliroC8Q) (96 min)*

Two questions, and the whole topic is answering them:

- **Authentication**: *who are you*, in a given context? A platform, an operating system, your phone.
- **Authorization**: *what can you do* in that context?

This topic is split over four chapters: history and the three building blocks (this one), the types of authentication, OAuth and OpenID Connect, and authorization with its security traps.

## How we got here

| Era | Proof of identity | Idea |
|---|---|---|
| Pre-industrial | a village elder vouches for you; a handshake | human, contextual **trust** |
| Medieval | wax seals | something you **have** |
| Industrial | telegraph pass phrases | something you **know** |
| 1961 | passwords on MIT's time-sharing system | passwords for many users |
| 1970s | public-key cryptography | the base of modern protocols |
| 1990s | multi-factor authentication | **combine** proofs |
| 2000s onward | tokens, OAuth, passwordless | cloud, mobile and APIs |

**Implicit trust did not scale.** An elder's word counts in one village, not across countries, so society needed proof that didn't depend on personal acquaintance. **Seals** were early authentication tokens, and forging them was an early **authentication bypass attack**, which drove watermarks and codes. With the telegraph, operators agreed on **static pass phrases**: shared secrets.

On MIT's **Compatible Time-Sharing System (CTSS)**, passwords kept users' data apart, but were stored in **plain text**, and the password file was once printed out. That incident is where the rule comes from: never store passwords in plain text.

### Hashing

The answer was **hashing**: an algorithm turns a string of any length into a **fixed-length** value. Three characters or a hundred, the output is the same size; the same input always gives the same output; and it can't be reversed.

With hashing, authentication began to line up with the three core aims of information security: **confidentiality, integrity and availability**.

In the 1970s **Diffie and Hellman**'s key exchange introduced asymmetric cryptography, letting two parties agree a shared secret over an untrusted medium. It underpins **public key infrastructure**. **Kerberos** added ticket-based authentication through a trusted third party, a forerunner of tokens.

### Multi-factor authentication

By the 1990s passwords alone fell to brute force and dictionary attacks. **MFA** combines different kinds of proof:

<div class="prose-diagram">
<img src="./images/08-mfa.svg" alt="From the video: something you know, something you have and something you are" />
</div>

Biometrics brought their own problems: false positives and negatives, and keeping the stored templates safe.

### What comes next

Cloud, mobile and APIs brought OAuth 2.0, JWTs, zero-trust architecture and passwordless sign-in such as **WebAuthn**, with a private key held in hardware. Candidates for the future include decentralised identity, behavioural biometrics and **post-quantum cryptography**, since a capable quantum computer would break today's public-key algorithms such as RSA.

## The three building blocks

Sessions, JWTs and cookies appear in nearly every flow.

### Sessions

HTTP is **stateless**. That was ideal for the early web of static pages you read and left. Then pages became dynamic: a shop has to remember your cart, a site has to keep you logged in as you move around. A **session** gives the server a temporary memory of you.

1. **Creation.** At login the server creates a unique **session ID** and stores it with your data (role, cart, whatever it will need) in a persistent store.
2. **Delivery.** The ID goes to the browser in a **cookie**, and comes back with every later request, so the server can look you up.
3. **Expiry.** Sessions are short-lived, say 15 minutes, after which a new one is needed.

Where sessions are stored has moved on as traffic grew:

<div class="prose-diagram">
<img src="./images/08-storage.svg" alt="From the video: session storage moved from files, to a database, to distributed in-memory stores" />
</div>

**Redis** or **Memcached** keep data in RAM, so lookups are much faster than in a disk-backed database.

### JSON Web Tokens (JWT)

By the mid 2000s applications were spread around the world, and server-side state became a bottleneck: **memory** to hold millions of sessions, and **replication** of them between regions, with latency and consistency problems. The answer was to move the state off the server. **JWT**, formalised in 2015, carries **claims** between parties in a **self-contained**, signed token.

A JWT has three parts:

<div class="prose-diagram">
<img src="./images/08-jwt.svg" alt="From the video: a JWT is a header, a payload and a signature" />
</div>

```json
// header
{ "alg": "HS256", "typ": "JWT" }

// payload
{ "sub": "1234567890", "name": "John Doe", "iat": 1516239022 }
```

- **Header**: metadata, such as the signing algorithm.
- **Payload**: the data. `sub` holds the user's ID, from your database, an auth provider or anywhere else. `iat` is *issued at*. You may add fields such as `name` or `role` (admin, editor, viewer).
- **Signature**: made with a secret key only you hold. Change anything in the token and verification fails.

> [!WARNING]
> A JWT is **signed, not encrypted**. The header and payload are only base64url-encoded, and anyone holding the token can read them. Never put secrets in the payload.

What this buys:

1. **Statelessness**: no session storage on the server.
2. **Scalability**: in a microservice setup, any service holding the key can verify the user. (With HS256 that key can also *issue* tokens, so asymmetric signing is often preferred across services.)
3. **Portability**: a compact, URL-safe string that travels in headers, cookies or URLs. It can be put in local storage, but **shouldn't be**.

And what it costs:

- **Theft.** Whoever holds your token can act as you until it expires.
- **Revocation.** The server can't cancel one token. Changing the secret does, but logs *everyone* out.

One workaround is a **hybrid**: verify the signature as usual, then check a **blacklist** of revoked tokens in Redis or a database. But then you are doing a storage lookup again, so why not be stateful from the start?

The video's advice: in a medium or large system, use an **authentication provider** (Auth0, Clerk) and let the algorithms, salting and hashing be their headache. When learning, build your own once to understand the trade-offs.

### Cookies

A cookie lets a **server store a piece of information in the user's browser**. The browser sends it back only to the site that set it, automatically, with every request.

<div class="prose-diagram">
<img src="./images/08-cookie.svg" alt="From the video: login, the server sets a cookie, and the browser sends it back on each request" />
</div>

The cookie may hold a session ID or a JWT. Either way the server can hand out a credential and get it back with no work in your frontend code.
