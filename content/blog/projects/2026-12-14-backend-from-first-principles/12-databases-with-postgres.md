---
title: 12. Mastering Databases with Postgres
---

*Video: [Mastering Databases with Postgres](https://www.youtube.com/watch?v=F7Vwp2Xo5Do) (2 h 45 min)*

Interacting with databases is one of the most important and most frequent things a backend does, so understanding the concepts around it is crucial to being efficient at the job.

This chapter comes in three parts:

- this one: why databases exist, what a DBMS does, why Postgres, and its data types;
- [12.1](./12.1-schema-and-migrations.md): migrations, and modelling a project management platform;
- [12.2](./12.2-queries-indexes-triggers.md): the queries behind the API, indexes and triggers.

The video deliberately skips SQL basics (create table, select, order by, group by) and asks you to learn them first. If you want a refresher, the appendix [A. PostgreSQL and Database Reference](./90-postgresql-reference.md) covers them.

## Why do we need databases?

At its core a database is a way to **persist information across sessions**. **Persistence** means storing data so that it survives even after the program that created it has stopped.

Think of a to-do app. You add items and tick them off. When you close it and open it again, everything is in the state you left it. Without persistence you would recreate your list every time you opened the app and lose all your progress.

## What counts as a database?

The word is very broad. In the simplest sense, **any structured storage** can be considered a database:

- the **contact list** on your phone;
- your browser's **local storage**, session storage and cookies (open the developer tools, go to Application, and you can see the key-value entries a site like Excalidraw has stored);
- even a **text file** where you jot down notes.

The common pattern: a database is a persistent system that offers ways to **create, read, update and delete** data (CRUD).

In the context of backend systems, though, "database" means something narrower: a **disk-based database**, stored on an HDD or SSD.

## Why disk and not RAM?

The CPU can reach two kinds of memory: **primary memory** (RAM) and **secondary memory** (disk).

<div class="prose-diagram"><img src="./images/12-disk-vs-ram.svg" alt="From the video: RAM is fast, small and expensive and is used for caches; disk is slower, large and cheap and is used by databases" /></div>

| | RAM (primary) | Disk (secondary) |
| --- | --- | --- |
| Speed | very fast | relatively slow |
| Cost | relatively expensive | relatively cheap |
| Typical laptop | 8, 16, 32 GB (64 to 128 GB at the high end) | 512 GB to 2 TB |
| Used by | caches such as Redis, in-memory caches | databases such as Postgres and MongoDB |

For databases, **space matters most**, and we can trade away a fair amount of speed to get it. For caching the priority is reversed, which is why caches live in RAM. How a database lays data out on disk, and the algorithms around that, is a deep subject that the video leaves alone. At the application level this distinction is what you need.

## The DBMS

Storing data is not enough. We also need efficient ways to retrieve it, change it and delete it, possibly across hundreds or thousands of gigabytes. The software that does this is a **Database Management System (DBMS)**. On a very high level it stores the data and provides CRUD operations to its clients.

<div class="prose-diagram"><img src="./images/12-dbms-jobs.svg" alt="From the video: the four responsibilities of a DBMS: data organization, access, integrity and security" /></div>

1. **Data organization**: organize the data so that fetching, updating and creating are all efficient.
2. **Access**: provide the methods to create, read, update and delete.
3. **Integrity**: keep the data accurate and valid. On an e-commerce platform, each order has a payment amount stored as a number. If someone tries to insert the string `"something"` there, the database should refuse. That is its responsibility.
4. **Security**: protect the data from unauthorized access, using different users and roles.

A DBMS also deals with things such as scaling and load balancing.

## Why not just use text files?

Before database software existed, people stored data in text files. That causes three problems.

**1. Parsing.** To find one customer, your application code has to read the file, split it into lines, split each line into fields and compare them. That is slow, especially in languages such as JavaScript, Ruby or Python compared with something like Rust, and it is error-prone: a mistake can corrupt data or return the wrong customer.

**2. No structure.** A text file accepts anything in any format. You cannot enforce that a field only holds a number, so you cannot promise consistency.

**3. Concurrency.** What happens when two people update the same value at the same time? Say a file holds `amount = 40`.

<div class="prose-diagram"><img src="./images/12-concurrency.svg" alt="From the video: two users both read amount 40, one writes 60 and the other writes 20, and whichever saves last wins" /></div>

Both read 40. One wants to add 20 and the other to subtract 20. The first saves 60, the second saves 20, and the result is 60 or 20 depending on which write lands last, which depends on the CPU scheduling and a thousand other things. You need concurrency mechanisms inside the database software to handle this, and a text file has none.

> [!NOTE]
> My addition: moving to a database does not fix this by itself. If your code still reads `amount`, computes in the application and writes the result back, you have the same lost update. Let the database do the arithmetic in one statement (`UPDATE accounts SET amount = amount + 20 WHERE id = 1`), or lock the row with `SELECT ... FOR UPDATE` inside a transaction.

## Relational and non-relational

There are two major types of DBMS.

A **relational** database organizes data into **tables, rows and columns**, with relationships between tables expressed through things such as **foreign keys**. Data must follow a **predefined schema**: before inserting anything you decide the tables, their columns and every column's type. That strictness buys **data integrity**: at any moment you can rely on the state of your data. We query these databases with **SQL** (Structured Query Language). Examples: PostgreSQL, MySQL, SQL Server.

A **non-relational** (NoSQL) database such as **MongoDB** does not force a schema. What a relational database calls a table is a **collection**, and a row is a **document**. Documents in the same collection can have different shapes.

| Relational | MongoDB |
| --- | --- |
| table | collection |
| row | document |
| every row has the same structure | each document can differ |
| integrity enforced by the database | integrity largely up to your application |

Flexibility is an advantage when you are prototyping and want to move fast without designing a schema. It is a disadvantage when correctness matters: without strong constraints and relationships, inconsistencies creep in. You end up enforcing the schema in application code, which adds complexity, and application code changes often, so it is easy to miss something.

Two examples from the video:

- **CRM** (customer relationship management): contacts and sales opportunities must be accurate and consistent, with complex queries over relationships. A **relational** database suits it.
- **CMS** (content management system): an article can contain text, images, code blocks, a YouTube embed, and you don't know all the shapes in advance. A **non-relational** database makes sense.

## Why Postgres

1. **Open source and free.** You can read the source and host it on your own servers, which many companies prefer.
2. **Sticks to the SQL standard.** If you ever need to move to another database such as MySQL, the changes are small.
3. **Extensible.** It is full of features (the documentation is very long) and has a good extension system.
4. Known for **reliability and scalability**.
5. **Very good JSON support.** This is the one that settles it. The main reason to reach for MongoDB is to store arbitrary, JSON-shaped data. Postgres has JSON types with good querying and indexing, so for a CMS-style field you can dump the content into a JSON column and keep everything else relational. No second database is needed.

MySQL may win some performance comparisons, but until you serve millions of users and are chasing a specific bottleneck it is not the question to spend time on. Make Postgres your first choice.

> [!NOTE]
> My addition on point 2: Postgres follows the standard closely, but migrating is not free. This very chapter uses `SERIAL`, `ILIKE`, `RETURNING`, `to_jsonb` and custom enum types, which are Postgres features or behave differently elsewhere.

## Data types

The video uses **TablePlus**, a graphical database client, and starts with one table that has a column of nearly every type.

```sql
CREATE TABLE data_types_demo (
    id               SERIAL PRIMARY KEY,
    some_smallint    SMALLINT,
    some_integer     INTEGER,
    some_bigint      BIGINT,
    some_decimal     DECIMAL(10,2),
    some_numeric     NUMERIC(10,2),
    some_real        REAL,
    some_double      DOUBLE PRECISION,
    some_char        CHAR(10),
    some_varchar     VARCHAR(255),
    some_text        TEXT,
    some_boolean     BOOLEAN,
    some_date        DATE,
    some_time        TIME,
    some_timestamp   TIMESTAMP,
    some_timestamptz TIMESTAMPTZ,
    some_interval    INTERVAL,
    some_uuid        UUID,
    some_json        JSON,
    some_jsonb       JSONB,
    some_array       INTEGER[],
    some_inet        INET,
    some_macaddr     MACADDR,
    some_point       POINT,
    some_xml         XML
);

INSERT INTO data_types_demo (
    some_smallint, some_integer, some_bigint, some_decimal, some_numeric,
    some_real, some_double, some_char, some_varchar, some_text, some_boolean,
    some_date, some_time, some_timestamp, some_timestamptz, some_interval,
    some_uuid, some_json, some_jsonb, some_array, some_inet, some_macaddr,
    some_point, some_xml
) VALUES (
    32767, 2147483647, 9223372036854775807, 1234.56, 9876.54,
    123.456, 123.4567890123456, 'CHAR10PAD ', 'Variable length string',
    'Long text content can go here', TRUE,
    '2024-03-14', '15:30:00', '2024-03-14 15:30:00', '2024-03-14 15:30:00+00',
    '2 years 3 months 4 days',
    'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    '{"name": "John", "age": 30}', '{"name": "John", "age": 30}',
    ARRAY[1,2,3,4,5], '192.168.1.1', '08:00:2b:01:02:03',
    '(10.5,20.5)', '<root><element>Some XML</element></root>'
);
```

### Integers and serial

`SERIAL` is an integer that **auto-increments**: omit `id` in an insert and the database fills in the next number. `BIGSERIAL` has a much larger maximum, so production systems usually pick it for primary keys. A **primary key** is a unique field that identifies a row.

`SMALLINT`, `INTEGER` and `BIGINT` are all whole numbers with different capacities.

> [!NOTE]
> Two small corrections to the video. The order of size is `SMALLINT` < `INTEGER` < `BIGINT` (2, 4 and 8 bytes), and a `SERIAL` column starts at **1** by default, not 0.

### Decimals and floats

`DECIMAL` and `NUMERIC` are the same thing in Postgres. In `DECIMAL(10,2)`, **10** is the total number of digits and **2** is how many of them come after the decimal point. So `12345678.90` fits, and one more digit in front does not.

`REAL` and `DOUBLE PRECISION` are **floating point** types, stored in a very different way.

The rule of thumb:

- If **accuracy matters**, such as for a **price** that goes into many calculations, use `DECIMAL`.
- If tiny discrepancies don't matter, such as the **size of an area** like `67.8987`, use a float. Floats are faster to compute with and are preferred in much scientific computing.

That answers "if decimals are always accurate, why not always use them?": the accuracy costs speed.

### Strings: CHAR, VARCHAR, TEXT

| Type | Storing `'ab'` | Limit |
| --- | --- | --- |
| `CHAR(10)` | padded with 8 spaces to length 10 | 10 |
| `VARCHAR(255)` | stored as 2 characters | 255, or the database raises an error |
| `TEXT` | stored as 2 characters | no length you set |

**Don't use `CHAR`** unless every value really has the same length, such as two-letter day codes (`Mo`, `Tu`, `We`).

Between `VARCHAR` and `TEXT`, the video says **always choose `TEXT`**, for these reasons:

- The Postgres documentation says there is no meaningful performance difference between them. Beliefs like "`VARCHAR(255)` is faster" or "you can't index `TEXT`" come from other databases.
- `255` is a convention from MySQL, where it means something. In Postgres people type it without thinking. A newcomer then assumes the number has a reason and goes digging for it.
- If you later need a longer value, changing the limit means a **database migration** on a table full of data, which is riskier than changing application code.
- Backends reach the database through a **driver**, with plenty of application code in between, so length rules can live there.

> [!NOTE]
> The video puts the upper limit of a `TEXT` value at about 250 MB. The documented limit is about **1 GB**. Also, if you want the database itself to guarantee a length, `TEXT` plus `CHECK (char_length(name) <= 500)` does it.

### Booleans, dates and times

`BOOLEAN` is true or false. `DATE` is a date, `TIME` a time of day, `TIMESTAMP` both, `TIMESTAMPTZ` a timestamp with time zone, and `INTERVAL` a duration such as "10 days" or "1 week".

> [!NOTE]
> My addition: despite the name, `TIMESTAMPTZ` does **not** store the time zone. It converts what you give it to UTC, stores that instant, and shows it in your session's time zone. If you need to know the user's zone, keep it in its own column.

### UUID

A popular choice for primary keys because they are URL-friendly and unique. Postgres has a native `UUID` type.

### JSON and JSONB

- `JSON` stores the **plain text** you sent.
- `JSONB` ("JSON binary") parses it into Postgres's own binary format, which gives better performance and more query and indexing features.

Use `JSONB` most of the time. It is a Postgres feature, not part of the SQL standard.

### The rest

There are **array** types (`INTEGER[]` and arrays of other types), and types for network addresses, MAC addresses, geometric points and XML. You rarely need those day to day. The official documentation covers them.

Next: [modelling a real database](./12.1-schema-and-migrations.md).
