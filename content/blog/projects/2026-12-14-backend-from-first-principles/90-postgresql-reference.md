---
title: A. PostgreSQL and Database Reference
---

> [!NOTE]
> This appendix is mine, not from the video series. It collects the database ideas, clauses and keywords that the chapters lean on. Every `sql` block in A to A.3 was run on PostgreSQL 18.

It comes in three parts:

- this page: database ideas, the sample schema, defining tables and changing data;
- [A.1 Querying](./90.1-querying.md): clauses, joins, grouping, window functions, CTEs;
- [A.2 Medium problems](./90.2-medium-problems.md): the query shapes backends need most, from LeetCode;
- [A.3 Hard problems](./90.3-hard-problems.md): interview-grade questions that combine them.

## Database ideas in one page

| Idea | Meaning |
| --- | --- |
| **Table, row, column** | A table holds one kind of thing. A row is one of them. A column is one fact about it, with a type |
| **Primary key** | The column(s) that identify a row. Unique and not null |
| **Foreign key** | A column that must match a key in another table (or be null) |
| **Constraint** | A rule the database enforces on every write: `NOT NULL`, `UNIQUE`, `CHECK`, keys |
| **Relationship** | One-to-one, one-to-many (a foreign key), many-to-many (a linking table) |
| **Normalization** | Store each fact once. If a user's name is copied into every task, renaming them means updating many rows, and one missed row is a lie |
| **Index** | A separate sorted structure that finds rows without reading the whole table. Speeds reads, costs a little on writes |
| **Transaction** | A group of statements that all happen or none do |
| **Migration** | A versioned, ordered change to the schema, kept with the code |

A rough guide to normal forms: every column holds a single value (1NF), every non-key column depends on the **whole** key (2NF), and on **nothing but** the key (3NF). Break these deliberately, for measured speed, not by accident.

### ACID and isolation

A transaction is **Atomic** (all or nothing), **Consistent** (constraints hold before and after), **Isolated** (concurrent transactions don't see each other's half-done work) and **Durable** (once committed, it survives a crash).

This is the answer to the text-file problem in [chapter 12](./12-databases-with-postgres.md), where two people change the same amount at once.

| Isolation level | What a transaction sees |
| --- | --- |
| `READ COMMITTED` (default) | Each statement sees data committed before that statement began |
| `REPEATABLE READ` | The whole transaction sees one snapshot |
| `SERIALIZABLE` | As if transactions ran one at a time; a transaction may fail and must be retried |

## The sample schema

This is the project-management model from the video, with a little data of my own. The queries in the next pages use it.

```sql
DROP SCHEMA IF EXISTS book CASCADE;
CREATE SCHEMA book;
SET search_path = book;

CREATE TYPE project_status AS ENUM ('active', 'completed', 'archived');
CREATE TYPE task_status    AS ENUM ('pending', 'in_progress', 'completed', 'cancelled');
CREATE TYPE member_role    AS ENUM ('owner', 'admin', 'member');

CREATE TABLE users (
  id         int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email      text NOT NULL UNIQUE,
  full_name  text NOT NULL,
  manager_id int REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id       int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name     text NOT NULL,
  status   project_status NOT NULL DEFAULT 'active',
  owner_id int NOT NULL REFERENCES users (id) ON DELETE RESTRICT
);

CREATE TABLE tasks (
  id          int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id  int NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  title       text NOT NULL,
  priority    int NOT NULL DEFAULT 1 CHECK (priority BETWEEN 1 AND 5),
  status      task_status NOT NULL DEFAULT 'pending',
  assigned_to int REFERENCES users (id) ON DELETE SET NULL,
  due_date    date,
  meta        jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE project_members (
  project_id int NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id    int NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role       member_role NOT NULL DEFAULT 'member',
  PRIMARY KEY (project_id, user_id)
);

INSERT INTO users (email, full_name, manager_id) VALUES
  ('asha@example.com', 'Asha Rao', NULL),
  ('ben@example.com',  'Ben Carter', 1),
  ('chen@example.com', 'Chen Li', 1),
  ('dee@example.com',  'Dee Moss', 2);

INSERT INTO projects (name, status, owner_id) VALUES
  ('Website', 'active', 1),
  ('Mobile app', 'active', 2),
  ('Old intranet', 'archived', 1);

INSERT INTO tasks (project_id, title, priority, status, assigned_to, due_date, meta) VALUES
  (1, 'Design home page', 3, 'completed',   2, '2026-01-10', '{"tags": ["ui"]}'),
  (1, 'Write copy',       2, 'in_progress', 3, '2026-01-20', '{"tags": ["content"]}'),
  (1, 'Set up hosting',   5, 'pending',     2, '2026-01-15', '{}'),
  (2, 'Login screen',     4, 'pending',     4, NULL,         '{"tags": ["ui", "auth"]}'),
  (2, 'Push alerts',      1, 'pending',  NULL, '2026-02-01', '{}');

INSERT INTO project_members (project_id, user_id, role) VALUES
  (1, 1, 'owner'), (1, 2, 'member'), (1, 3, 'member'),
  (2, 2, 'owner'), (2, 4, 'member');
```

## Defining tables (DDL)

| Statement | Does |
| --- | --- |
| `CREATE TABLE / TYPE / INDEX / VIEW / SCHEMA` | Make an object |
| `ALTER TABLE` | Add, drop or change columns and constraints |
| `DROP` | Remove an object |
| `TRUNCATE` | Empty a table quickly |

```sql
ALTER TABLE users ADD COLUMN phone text;
ALTER TABLE users ADD CONSTRAINT phone_shape CHECK (phone ~ '^\+[0-9]{7,15}$');
ALTER TABLE users ALTER COLUMN full_name SET NOT NULL;

-- foreign keys are not indexed automatically
CREATE INDEX tasks_project_id_idx  ON tasks (project_id);
CREATE INDEX tasks_assigned_to_idx ON tasks (assigned_to);
CREATE INDEX tasks_open_due_idx    ON tasks (due_date) WHERE status <> 'completed';  -- partial index
CREATE INDEX tasks_meta_idx        ON tasks USING gin (meta);                        -- for jsonb
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));                   -- expression index

CREATE VIEW open_tasks AS
  SELECT * FROM tasks WHERE status IN ('pending', 'in_progress');
```

Notes that save pain later:

- `PRIMARY KEY` and `UNIQUE` create their own index. Don't add a second one.
- A composite index on `(project_id, user_id)` also serves lookups on `project_id` alone, but not on `user_id` alone.
- Prefer `text` over `varchar(n)`, `numeric` for money, `timestamptz` for moments, `GENERATED ... AS IDENTITY` or `uuid` for keys.
- On a large live table, `CREATE INDEX CONCURRENTLY` builds without blocking writes (it cannot run inside a transaction).
- A B-tree index cannot help `ILIKE '%word%'`. For searching inside text, use a trigram or full-text GIN index: see [search in practice](./15.1-search-in-practice.md).

## Changing data (DML)

```sql
INSERT INTO tasks (project_id, title) VALUES (2, 'Settings page')
RETURNING id, status, priority;

UPDATE tasks SET status = 'in_progress', priority = priority + 1
WHERE title = 'Settings page'
RETURNING *;

DELETE FROM tasks WHERE title = 'Settings page' RETURNING id;

-- upsert: insert, or update if the key already exists
INSERT INTO project_members (project_id, user_id, role) VALUES (1, 2, 'admin')
ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role;

-- update using another table
UPDATE tasks t SET priority = 5
FROM projects p
WHERE p.id = t.project_id AND p.name = 'Mobile app' AND t.status = 'pending';
```

## Transactions and locks

```sql
BEGIN;
  SELECT * FROM tasks WHERE id = 3 FOR UPDATE;          -- lock the row until commit
  UPDATE tasks SET assigned_to = 3 WHERE id = 3;
  SAVEPOINT before_risky_step;
  UPDATE tasks SET priority = 1 WHERE id = 3;
  ROLLBACK TO SAVEPOINT before_risky_step;              -- undo only the last step
COMMIT;

-- the safe form of "read, add 20, write back": let the database do the arithmetic
UPDATE tasks SET priority = LEAST(priority + 1, 5) WHERE id = 2;
```

`FOR UPDATE SKIP LOCKED` lets several workers take different rows from the same table, which makes a table usable as a job queue.

## Finding out why a query is slow

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM tasks WHERE project_id = 1;
```

Read the plan from the innermost line out. `Seq Scan` reads the whole table (fine for small ones), `Index Scan` uses an index, and a large gap between estimated and actual rows suggests stale statistics (`ANALYZE`).
