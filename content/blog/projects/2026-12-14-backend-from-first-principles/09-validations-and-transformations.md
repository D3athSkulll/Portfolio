---
title: 9. Validations and Transformations
---

*Video: [Validations and transformations for backend engineers](https://www.youtube.com/watch?v=qedj_JjjL-U) (43 min)*

This one is about a set of rules and guidelines to keep in mind while you design your APIs. They are mostly about **data integrity** and **security**, and that is where validations and transformations come into play.

## Where it sits: three layers

A typical backend has different layers of execution. [Chapter 10](./10-controllers-services-repositories.md) covers them properly; for now you need the shape.

| Layer | What it deals with |
| --- | --- |
| **Repository** (bottom) | Database connections and query execution: insertions, deletions, everything related to data. A relational database, Redis, or any other persistent storage |
| **Service** (middle) | Your business logic. Calls one or more repository methods, sends notifications to devices, sends emails, makes webhook calls |
| **Controller** (top) | Everything HTTP: which success or error code to return, what format the data goes out in, what validations are needed. Calls the service method for this API and returns whatever it gives back |

The reason to keep the controller and service apart is that we want the HTTP-related stuff in its own layer. The controller handles all the data coming from clients and all the data going out. Internally it calls the service layer, which may or may not call the repository layer, depending on the requirement.

Now, where do validation and transformation happen? A request arrives, it goes through the route matching algorithm, and the matched route calls its controller method. **After the route is matched, and before any significant logic runs** (before business logic, before any service method), that is where we validate and transform.

<div class="prose-diagram"><img src="./images/09-layers.svg" alt="From the video: Request passes route matching, then validation and transformation, then controller, service and repository" /></div>

## Why validate at all

Picture a server with clients all over the world, all making API calls. Whatever they send (the **JSON payload**, the **query parameters**, the **path parameters**, the **headers**), before any of it enters the server we want to make sure it is in the expected format.

Say an API expects a JSON body with a field called `name`, which must be a string between 5 and 100 characters. You can be as specific as you like; that is the basic idea. At the entry point we run a **validation and transformation pipeline**, which is usually a middleware or a utility function reused by every API, and we hand it a **schema** to validate against. It goes level by level:

1. Is there a `name` field at all? If not, reply right away: *the name field is required*.
2. Is it a string? If the client sent an array or a boolean, reply: *expected a string*.
3. Is its length between 5 and 100? A whole paragraph is too long, two characters is too short. Reply with whatever custom message you have.

Only if all of that passes does the request go on.

<div class="prose-diagram"><img src="./images/09-entry-gate.svg" alt="From the video: JSON bodies, query parameters and path parameters from many clients all pass one entry point before reaching the server" /></div>

The reason to do it at the entry point is that we don't want any **unexpected state**: our system should not break under unexpected circumstances.

### What happens without it

Imagine there is no validation, and the client sends this:

```json
{ "name": 0 }
```

The controller calls the service, the service runs the business logic and calls a repository method, and the repository runs an insert into a `books` table. That table was created with a type constraint:

```sql
CREATE TABLE books (
  name TEXT NOT NULL
);
```

The video's account: the column expects `text`, the client sent a number, so the database call fails, and depending on the server's error handling the client gets a **500 Internal Server Error**, "something unexpected happened in the server". That is a very poor experience for a basic API. What we want instead is a **400 Bad Request** at the entry point: *the data you sent does not satisfy our constraints, try again with the right format*.

<div class="prose-diagram"><img src="./images/09-bad-insert.svg" alt="From the video: Without validation the bad value travels to the database; with validation it is rejected with a 400 at the entry point" /></div>

> [!WARNING]
> My correction, tested on PostgreSQL 18: this exact insert does **not** fail. Postgres converts the number to text and stores the string `'0'`.
>
> ```sql
> INSERT INTO books (name) VALUES (0);  -- INSERT 0 1
> SELECT name, pg_typeof(name) FROM books;  -- 0 | text
> ```
>
> Some database drivers reject the mismatch before it reaches Postgres, so you may still see the 500. But you cannot count on the database to catch it, which makes the argument for validation stronger: the other outcome is junk data saved with no error at all.

## The demo setup

The demo server runs on `localhost:3000`, and requests are made from Insomnia, an API client. There is one endpoint per kind of check: syntactic, semantic, complex, transformation and type.

Start with an empty body:

```http
POST /api/validation/syntactic

{}
```

The response is a set of errors: the API expects three fields, `email`, `phone` and `date`, and all of them are required. Fill them with random values:

```json
{ "email": "random", "phone": 12345, "date": "2025-01-11" }
```

Now you get two errors: an invalid email format, and `phone` expected a string but received a number. Fix the email first:

```json
{ "email": "random@test.com", "phone": 12345, "date": "2025-01-11" }
```

```json
{
  "errors": [
    { "path": "phone", "message": "Expected string, received number" }
  ]
}
```

Send `"phone": "12345"` and the response is **200 OK**.

## The three types of validation

There can be more, depending on your requirements, but these are the three you will run into most.

### 1. Syntactic validation

Does the value have the right **structure**?

- **Email.** A first part, the `@` character, then a domain: a name followed by a top-level domain such as `com` or `in` (there are thousands of these). The validation algorithm, from whatever language or library you use, checks the string against that structure and throws an error if it doesn't match.
- **Phone number.** A country code followed by digits, for example `+91` then 10 digits. How many digits follow depends on the country code.
- **Date.** Whatever structure the API expects, for example year, then month, then day.

### 2. Semantic validation

Does the value **make sense**?

- **Date of birth.** It cannot be in the future. If today is 11 January 2025, a date of birth of 13 January 2025 makes no sense.
- **Age.** If someone sends `365`, the pipeline should reject it. That does not make sense, at least not yet.

In the demo, an empty body returns:

```json
{
  "errors": [
    { "path": "dateOfBirth", "message": "Required" },
    { "path": "age", "message": "Expected number, received nan" }
  ]
}
```

With `{ "dateOfBirth": "1995-06-12", "age": 43 }` it succeeds and echoes the values back. Change the year to 2026 and you get *Date of birth cannot be in the future*. Change the age to `430` and you get *Number must be less than or equal to 120*. A logical human age is 1 to 120, even though a one-year-old won't be calling our API.

### 3. Type validation

The most basic one: does the **data type** match? String, number, boolean, array, or a nested JSON object with more of these inside.

The demo endpoint expects four fields. Send `"something"` for all of them:

```json
{
  "stringField": "something",
  "numberField": "something",
  "arrayField": "something",
  "booleanField": "something"
}
```

```json
{
  "errors": [
    { "path": "numberField", "message": "Expected number, received string" },
    { "path": "arrayField", "message": "Expected array, received string" },
    { "path": "booleanField", "message": "Expected boolean, received string" }
  ]
}
```

Fix them with `10`, `[1, 2]` and `false`, and there are still errors, this time **inside** the array:

```json
{
  "errors": [
    { "path": "arrayField.0", "message": "Expected string, received number" },
    { "path": "arrayField.1", "message": "Expected string, received number" }
  ]
}
```

You can enforce constraints on each element of an array too. Make both elements strings and the call succeeds.

These are not things to memorise. They are things to keep in mind while designing: how strict and how specific you want your validation pipeline to be.

<div class="prose-diagram"><img src="./images/09-form-analogy.svg" alt="My analogy: A paper form checked three ways: is it a number, does it have the right shape, does it make sense" /></div>

## Complex validation

Sometimes the rules depend on each other, according to what the service layer needs. The demo takes `password`, `passwordConfirmation` and `married`.

```json
{ "password": "random", "passwordConfirmation": "another", "married": false }
```

```json
{
  "errors": [
    { "path": "password", "message": "String must contain at least 8 character(s)" },
    { "path": "passwordConfirmation", "message": "Passwords don't match" }
  ]
}
```

Most platforms ask for the password twice, as a check on the integrity of what was typed, so the two values must always match.

Then there is a **conditional** rule. Set `married` to `true` and the API now demands another field, `partner`: *partner name is required when married is true*. While `married` is false, `partner` is optional.

```json
{
  "password": "randomrt",
  "passwordConfirmation": "randomrt",
  "married": true,
  "partner": "sam"
}
```

So one rule says two fields must be equal, and the other says one field's requirement depends on another field's value. Pipelines can express both.

## Transformation

**Transformation** means running some operations on the data the client sent, depending on the result of validation or as a default step.

### Casting query parameters

Take a paginated API:

```http
GET /bookmarks?page=2&limit=20
```

Everything from the client gets validated before it reaches the service layer, query parameters included. The rules:

- `page`: a number, greater than 0, less than 500
- `limit`: a number, greater than 0, less than 10,000 (the most we are willing to return at once)

But **query parameters are always strings** when they reach the server. A value may look like a number, but its type is string: `page = "2"`, `limit = "20"`. So the very first rule fails, and the user is told *page should be a number*.

The client did nothing wrong. It is the server's responsibility to **cast** the string into a number (to force one data type into another) and then run the checks.

<div class="prose-diagram"><img src="./images/09-query-cast.svg" alt="From the video: Query strings are cast to numbers before the range checks run" /></div>

So transformation can happen **before** validation, to make validation possible, or **after** it, to reshape data into what the server wants. We usually pair the two in a single pipeline, so that all the requirements and all the operations on input live in one place instead of being scattered.

### Normalising values

```http
POST /api/validation/transformation

{ "email": "rAndoM@test.com", "phone": "12345", "date": "2025-01-11" }
```

```json
{
  "email": "random@test.com",
  "phone": "+12345",
  "date": "2025-01-11T00:00:00.000Z"
}
```

The server lowercased the email, added a `+` to the phone number, and turned the date into a different format, all before doing anything else with the data, for the convenience of the service layer.

## Frontend validation is not backend validation

People sometimes make the mistake of **replacing** backend validation with frontend validation.

A platform has a form with a `name` input. The frontend checks the length or the type; if it fails, it shows an error in the form, and if it passes, it calls the API. You need both this and the server-side check, for every interaction:

| | Frontend validation | Backend validation |
| --- | --- | --- |
| Purpose | **User experience**: immediate feedback | **Security** and **data integrity** |
| Is it required? | A nicety | Mandatory |

A server can have many different clients. It may have a convenient web app that validates everything, but as we just saw, it can also be called from Postman or Insomnia, where there is no user interface acting as a proxy and so no frontend validation at all. If the backend depends on the frontend for security or integrity, it breaks when the client changes. When you design an API, be as strict and specific as you can on the server **without thinking about what the client checks**.

<div class="prose-diagram"><img src="./images/09-front-back.svg" alt="From the video: A web form is checked in the browser and on the server; an API client skips straight to the server" /></div>

In the demo web app, a value like `someemail` in the email box shows *Invalid email format* and the network tab stays empty: no API call was made. Fix it to a proper address, submit, and now there is a `POST /api/validation/syntactic` that returns 200.

## What the schema might look like

> [!NOTE]
> Not from the video: it shows the behaviour, not the code. The error messages look like the ones from [Zod](https://zod.dev), a TypeScript schema library, so here is a sketch in Zod of rules like the ones above.

```ts
const pagination = z.object({
  page: z.coerce.number().int().min(1).max(500),   // cast, then check
  limit: z.coerce.number().int().min(1).max(10000),
});

const signup = z
  .object({
    email: z.string().email().toLowerCase(),
    dateOfBirth: z.coerce.date().max(new Date(), "Date of birth cannot be in the future"),
    password: z.string().min(8),
    passwordConfirmation: z.string(),
    married: z.boolean(),
    partner: z.string().optional(),
  })
  .refine((d) => d.password === d.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords don't match",
  })
  .refine((d) => !d.married || d.partner, {
    path: ["partner"],
    message: "Partner name is required when married is true",
  });
```

## Recap

- Validate everything from the client (body, query, path, headers) after route matching and before any real logic.
- Fail early with a 400 and a message that says what was expected. Good error messages double as documentation when there is none.
- **Syntactic**: right structure. **Semantic**: makes sense. **Type**: right data type. **Complex**: rules that depend on other fields.
- **Transform** to cast types and normalise values, in the same pipeline.
- Frontend validation is for user experience. Backend validation is for security and data integrity, and is never optional.
