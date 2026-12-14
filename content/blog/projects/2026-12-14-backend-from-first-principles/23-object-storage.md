---
title: 23. Object storage
---

*Video: [23. Object Storage - Everything You Need to Know: Part 1](https://www.youtube.com/watch?v=Ie0TjKI9cDI) (89 min)*

Your backend works. It has authentication, a database, handlers, services and repositories. Then a new requirement arrives: **users need to upload files**. To start with something simple, they want to change their profile picture.

This chapter follows the intuitive way of doing it until it breaks, and then builds the production way:

- this page: why files need a different kind of storage
- [Objects and keys](./23.1-objects-and-keys.md): what an object is, the folder illusion, designing keys
- [Inside object storage](./23.2-inside-object-storage.md): durability, the index, conditional writes
- [Uploading files](./23.3-uploading-files.md): streaming, pre-signed URLs and the two-phase flow

Part 2 of the video is [chapter 24](./24-large-files.md): large files, downloads and cost.

## The naive way

The browser sends the file as **form data**. The obvious thing is to take it out of the request and save it where files are saved: the server's **local file system** (ext4, btrfs or whatever Linux file system you run). The next request will want the file back, so record its path in the database.

```js
const multer = require('multer')
const upload = multer({ storage: multer.memoryStorage() })

app.post('/upload', upload.single('avatar'), async (req, res) => {
  const file = req.file
  const path = `/home/app/uploads/${file.originalname}`
  await fs.writeFile(path, file.buffer)

  await db.query(
    'UPDATE users SET avatar_path = $1 WHERE id = $2',
    [path, req.user.id]
  )
  res.json({ ok: true })
})
```

<div class="prose-diagram">
  <img src="./images/23-naive.svg" alt="From the video: browser to server to local file system, with the path saved in the database" />
</div>

On the next `GET /profile`, read the row, take the path, read the file, send the bytes: row → path → file → rendered. Save the file, record the path, done. You have probably guessed that this is the wrong way. It can break on the very next request. But let us keep going and take the problems one at a time.

> [!WARNING]
> Building a path from `file.originalname` is a **path traversal** hole as well as a design mistake. [Keys](./23.1-objects-and-keys.md) covers why.

## It seems fine while files are small

A profile picture is somewhere from **300 KB to 10 MB**; a fancy mirrorless camera might give you 15 to 20 MB. One server, small files, no traffic spike: it all fits in memory and works.

Then comes **video**, for a feed or a chat: a few megabytes to a few **gigabytes**, through the same pattern. A user uploads a **4 GB** video. Your instance has **4 GB of memory**, and the framework very helpfully reads the **whole file into memory** before handing it to you (that is what `memoryStorage()` does).

The container runs out of memory and is killed: `OOMKilled`, exit code 137. It restarts automatically, and now **every file ever uploaded to that instance is gone**. A container's file system is **ephemeral**: it lasts until the container restarts.

And you scaled to three instances last month. The files on the other two survived, but only there, so **one request in three** for a profile picture returns `404 Not Found`.

What went wrong? One assumption: **that a file is something your application owns**. A file is data of a completely different shape from the JSON your server handles 95% of the time:

| | JSON | a file |
|---|---|---|
| **shape** | a few KB of text | gigabytes of bytes |
| **access** | read and written constantly | written once, read for years |
| **cost** | pennies per million rows | you pay per byte and per request |

The storage system built for this is **object storage**.

## Six problems

### 1. The disk is ephemeral

With Docker or Kubernetes, a platform such as Railway or Render, or serverless hosting such as Vercel or Netlify, your code runs in a container, and the container's file system exists only as long as it does. Same image, new instance: that is part of what **stateless** means.

A **deploy** is not an update, it is a **replacement**. The old container is destroyed and a new one is created from the latest image. The image holds your code and `node_modules`, not your users' files. **Every single deploy wipes them.**

If you know Docker you may be thinking of a **persistent volume**: storage attached to the container that survives restarts. That works for this one problem. It is not about files, it is about surviving the restart, and it still fails problems two and three.

### 2. Horizontal scaling

Three instances behind a [load balancer](./21.4-statelessness-and-load-balancing.md). The upload is routed to instance 1 and written to its disk. Two minutes later the same user comes back; round robin sends the request to instance 3, which has never seen the file.

<div class="prose-diagram">
  <img src="./images/23-instances.svg" alt="From the video: a load balancer sending a request to an instance that does not have the uploaded file" />
</div>

The chance of hitting the right instance is about **1 / N** (33% with three, 17% with six, 10% with ten), so scaling out makes it worse. Local files break the most important property of a horizontally scalable server: **statelessness**. A server should never hold state the other servers do not have.

### 3. A disk has a fixed size

You add instances **horizontally**, but a disk only grows **vertically**, by getting bigger. In the video's account that means downtime: stop writes, detach, resize, attach and copy. There is also a **ceiling**, the largest disk your provider sells.

Meanwhile uploads are usually the fastest-growing data you have, and people delete far less than they upload. A thousand users uploading 100 MB each is **100 GB a month, every month, forever**.

> [!NOTE]
> The downtime part is dated: the big clouds can enlarge a volume while it is attached and in use (AWS calls it Elastic Volumes), and you then grow the file system online. The ceiling and the one-disk problem remain.

### 4. Durability

Your server has one disk, and disks die: power failures, hardware crashes, a dropped laptop. If that was the only copy, the files are gone. Two terms:

- **Availability**: can you reach the data **right now**?
- **Durability**: does the data **still exist** anywhere at all?

An availability problem you can recover from by **waiting**. A durability problem you cannot: the data is gone. The industry's answer is **replication**, which drags in checksums, background corruption detection and repair. That is a whole engineering field, and not something to build alongside your to-do app.

### 5. Downloads

Every download goes through your server too. A **50 MB** file to a phone on a **2 Mbps** connection takes about **three and a half minutes**. For all that time a worker of yours (a goroutine, a thread, an event-loop task) does nothing but copy bytes slowly to a phone thousands of miles away.

Your server is not built for that. It is I/O-bound work, in the sense of the [concurrency chapter](./22-concurrency-and-parallelism.md), and it turns your server into a very expensive, very slow [CDN](./21.6-cdn-and-edge-computing.md) with perhaps a hundred concurrent connections.

### 6. No transaction between files and rows

The file system and the database are two separate systems.

- Write the file, then the insert **fails**: bytes on disk that nothing points at. An **orphan file** that nobody can reach and you still pay for.
- Insert the row, then the write **fails**: a path pointing at nothing, and an error every time that user opens their profile.

You want both to happen or neither, and you cannot have that across two systems with no shared undo. Remember this one. Object storage fixes the first five; this one only gets **easier**, with a [pattern](./23.3-uploading-files.md).

## Three kinds of storage

### Block storage

A raw array of fixed-size **blocks** (typically 512 bytes or 4 KB), each with a number. `read(9_000_000)`, `write(9_000_000, bytes)`, and that is the whole interface: no files, names or folders. It is what an **SSD** is, and what **Amazon EBS** (Elastic Block Store) hands you.

It is the lowest level and usually the fastest, with latency in **microseconds**, which is why databases such as PostgreSQL and MySQL sit on it. The trade-offs: the interface is too primitive to build an application on directly, and a volume attaches to **one machine at a time**.

> [!NOTE]
> Two adjustments. PostgreSQL does not address raw blocks: it keeps ordinary files on a file system and relies on the OS to write them (some databases bypass more of it). And some volume types can be attached to several machines (EBS Multi-Attach), though then a cluster-aware system has to coordinate the writes.

### File storage

A layer on top of blocks that adds directories, paths, permissions and inodes, and gives a very rich interface: open and close, seek to byte 5,000,000, overwrite four bytes in the middle, append, lock, rename a folder instantly and **atomically**. These are **POSIX semantics**. POSIX is a standard, not a product, for what an operating system should offer; offer most of it and you are **POSIX-compliant**.

The convenience needs **coordination**. A rename must be atomic: it happened or it did not. A reader should not see half a file, which is why editors write to a temporary file and swap it in on save. Two processes writing one file need locks. None of this stretches well across a **network**, a data centre or a continent. Network file systems such as **NFS** make it work, and pay for it elsewhere.

### Object storage

This starts from the opposite question. Not "how rich can the interface be?" but "**how little can we get away with**?", so that it can scale to **exabytes** across the planet. The answer is four operations:

| Operation | What it does |
|---|---|
| `PUT` | store an object under a name |
| `GET` | fetch an object by name |
| `DELETE` | delete an object by name |
| `LIST` | list the names |

<div class="prose-diagram">
  <img src="./images/23-storage.svg" alt="From the video: block storage, file system and object storage compared by their interfaces" />
</div>

We call it an **object**, not a file, because "file" makes you expect things it does not have:

- **No modifying in place**, no update, no append. Objects are **immutable**: you replace them. To change one byte of a 1 GB object you download 1 GB, change the byte and upload 1 GB.
- **No seek and no partial write.**
- **No real directories** ([prefixes](./23.1-objects-and-keys.md) fake them).
- **No rename**: copy to the new name, delete the old. A rename costs the size of the object.
- **No file locking.**
- **Higher latency**: milliseconds, often tens of them, because every operation is an **HTTP request** over a network.

> [!NOTE]
> This describes classic S3 buckets. AWS's newer S3 Express One Zone **directory buckets** add some of these back, including appends and renaming within a bucket. Also, you *can* read part of an object with a range request; part 2 of the video covers that.

<div class="prose-diagram">
  <img src="./images/23-cloakroom.svg" alt="My analogy: object storage as a cloakroom where you hand in a whole coat and get it back with a ticket" />
</div>

Why would anyone use storage like this? Because of what the missing features buy:

- Nothing can be modified, so there is **nothing to coordinate**. A whole class of distributed-systems problems disappears.
- No hierarchy, so **no tree** to maintain, lock or rebalance.
- Every request is self-contained HTTP, so **any of 10,000 servers** can answer it: horizontal scaling without limit.
- Capacity you **never provision** or resize.
- On Amazon S3, **eleven nines** of durability.
- **Anything that speaks HTTP** can use it, a browser, a CDN, a video player, a mobile app, **without going through your server**.

The trade is not special to storage. It shows up in caching, stateless servers and immutable deploys too: **to get huge scale you give up mutability**, changing things in place. Object storage is just the purest example.

## Recap

- Local files are **ephemeral**, tied to one instance, limited in size, not durable, expensive to serve, and share **no transaction** with your database.
- **Block** storage is fast and primitive, **file** storage is rich and needs coordination, **object** storage is minimal and scales.
- Objects are **immutable** and reached by name over HTTP.

Next: [objects and keys](./23.1-objects-and-keys.md).
