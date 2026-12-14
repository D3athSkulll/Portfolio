---
title: 24. Large files and multipart uploads
---

*Video: [24. Object Storage - Everything You Need to Know: Part 2](https://www.youtube.com/watch?v=iWrVCxexUWY) (50 min)*

Everything so far works for a few hundred megabytes. Large files break the single `PUT`, for four separate reasons.

## Why one PUT stops working

**1. A hard limit.** One upload request cannot exceed **5 GB**. No specification or backend of yours enforces that: the object store's API itself refuses. If you accept wedding footage (`reception.mp4`, 4.6 GB, is already close), drone video (9.8 GB) or database dumps (`orders.sql`, 18 GB), you are architecturally required to do something else.

**2. All or nothing.** You are at 4.8 GB of 5 GB and the Wi-Fi blinks. The upload is cancelled, there is no resume button, and the next attempt starts from zero. On a mobile network, where such a transfer takes 20 to 30 minutes, a glitch is common, not rare.

**3. Throughput.** One **TCP connection** (which sits under HTTP) often cannot saturate a link. Its speed is roughly **window size ÷ round-trip time**, and it is very sensitive to loss: drop one packet and the **congestion window** collapses and has to climb back. So on a 200 Mbps line a single stream may sit at 30. The fix is **more connections**: each has its own window, and a stalled one does not stop the others. That is all a download manager does when it opens eight connections for one file.

**4. User experience.** Progress on a single `PUT` jumps, sits and jumps. No pause, no resume, and closing the tab loses everything.

## Multipart upload

The protocol is three calls.

1. **`CreateMultipartUpload`**: send bucket, key and content type; get back an **upload ID**.
2. **`UploadPart`**, once per chunk: send the upload ID, a **part number** and the bytes; get back an **ETag**.
3. **`CompleteMultipartUpload`**: send the upload ID and every part number with its ETag, in order. One object appears at the key.

<div class="prose-diagram">
  <img src="./images/23-multipart.svg" alt="From the video: create a multipart upload, upload parts in any order, then complete it" />
</div>

The upload ID names a **staging area**, like git's: changes added but not committed, which you can throw away. Parts accumulate there, and **nothing exists at your key**: a `GET` returns `404` until you complete.

The parts are **independent HTTP requests**. They can go in parallel and arrive in any order (part 7 before part 2 is fine). If part 5 fails you retry part 5 alone. **Keep every ETag**; you send them all back at the end.

Completing takes about as long for 50 GB as for 50 MB, a few hundred milliseconds. The store does not copy the data into one piece: the [metadata plane](./23.2-inside-object-storage.md) just records that this object consists of these parts in this order.

> [!NOTE]
> Usually quick, but AWS documents that completion can take **several minutes**, and that it can answer `200` with an **error in the body**. Let the SDK handle it, or parse the response.

## Choosing the part size

There is a hard cap of **10,000 parts**. With the default 5 MB parts that is **50 GB**. Start uploading 60 GB that way and it fails at part **10,001**, after 50 GB has already crossed the wire. So **compute** the part size; do not just pick it.

```text
part size = max( your default , file size / 10,000 )
```

| File | file size / 10,000 | your default | you use |
|---|---|---|---|
| 4 MB | 0.0004 MB | 16 MB | 16 MB (one part) |
| 3 GB | 0.3 MB | 16 MB | 16 MB (the default wins) |
| 600 GB | about 62 MB | 16 MB | about 62 MB (the formula wins) |

A small file does not need 10,000 parts, which is what the default is for. A floor of **16 MB** handles files up to 160 GB, and **32 MB** up to 320 GB, without thinking about it.

Why not huge parts? The **part is your retry unit**. A failed 500 MB part is 500 MB to resend; a 32 MB part is cheap. The sweet spot is about **16 to 64 MB**.

<div class="prose-diagram">
  <img src="./images/23-retry.svg" alt="From the video: resending one 500 megabyte part compared with one 32 megabyte part" />
</div>

> [!NOTE]
> Also respect the store's own limits: on S3 every part except the last must be at least 5 MiB and at most 5 GiB. Round the part size **up**, or a file just over a boundary needs part 10,001.

## The ETag bug

For a single `PUT`, the ETag is the **MD5 hash** of the object's bytes. So people, very reasonably, hash the file locally and compare: if they match, the upload was clean.

With multipart it is **not** the MD5 of your file. It is the **MD5 of all the parts' MD5 hashes joined together**, followed by `-` and the number of parts (`…-63`). Your check fails on a perfectly good upload.

For real end-to-end integrity, do not use ETags:

- use the **checksum** feature: modern SDKs compute a **CRC32C** or SHA-256 per part, and S3 verifies it
- or, what the author does: compute **SHA-256** on the client, send it as **user metadata**, and verify it in a background job after the upload. Deduplication comes with it.

> [!NOTE]
> Even the single-`PUT` rule has exceptions (objects encrypted with KMS or your own keys have ETags that are not the MD5). For multipart, SHA-256 is combined per part, not computed over the whole object; full-object checksums are offered for the CRC family. And deduplicate only on a hash **your side has verified**, never on the client's claim.

## Abandoned uploads

Say 300 parts of 32 MB are up, about **10 GB**, and the user closes the tab. Neither `Complete` nor the fourth call, **`AbortMultipartUpload`**, ever happens. The parts **stay stored and billed, every month**, and you cannot see them: `LIST` returns objects, and this is not one.

The demo bucket's console shows one object of 184 MB. Ask for unfinished uploads and there are three more, holding about 460 MB:

```bash
aws s3api list-multipart-uploads --bucket $B --query 'Uploads[].[Key,Initiated]' --output table
# abandoned/backup.tar.gz, abandoned/big-video.mp4, abandoned/dataset.parquet
```

The fix is a **lifecycle rule** that aborts incomplete uploads after 7 days:

```json
{"Rules":[
  {"ID":"abort-incomplete-multipart","Status":"Enabled","Filter":{},
   "AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}
]}
```

```bash
aws s3api put-bucket-lifecycle-configuration --bucket $B --lifecycle-configuration file://rules.json
```

**Put it on every bucket, on day one, before any feature.** It costs nothing and closes the leak.

## The production architecture

[Pre-signed URLs](./23.3-uploading-files.md) plus multipart:

1. The browser calls `POST /uploads/init` with the file name, size and type. No bytes.
2. The backend authorizes, computes the part size, calls `CreateMultipartUpload`, inserts a **`pending`** row and **pre-signs a URL per part**. It returns the upload ID, part size and URLs.
3. The browser uploads **4 to 6 parts in parallel**, straight to the bucket.
4. The browser calls `POST /uploads/complete` with each part number and ETag.
5. The backend calls `CompleteMultipartUpload`, then **`HeadObject`** to check type and size.
6. The row becomes **`ready`**. With a queue, emit a `file.uploaded` event: audit log, a WebSocket message to the UI.

<div class="prose-diagram">
  <img src="./images/23-largeflow.svg" alt="From the video: init, parallel part uploads, completion and verification between browser, backend and bucket" />
</div>

Four notes on it:

1. **Do not pre-sign 10,000 URLs up front.** That is about 6 MB of JSON before a byte moves. Sign about **100 at a time** as the browser works through them.
2. **4 to 6 parallel uploads.** More and they just fight each other for bandwidth.
3. **A browser can slice a file without loading it.** The `Blob` is lazy:
   ```js
   const blob = file.slice(start, end);
   await fetch(url, { method: "PUT", body: blob });
   ```
   Memory is about **part size × concurrency** (32 MB × 5 = 160 MB), not 4.6 GB.
4. **Expose `ETag` in CORS** (`"ExposeHeaders": ["ETag"]`). Without it the `PUT` succeeds, the bucket sends the ETag, the browser hides it and you cannot complete.

> [!WARNING]
> Part uploads are pre-signed `PUT`s, which the earlier page said do not limit size. A client can send far more than you planned. Verify the total after completion (step 5), reject and delete what is over your limit, or sign each part's `Content-Length`.

### Resume comes free

The page refreshes. The client asks the backend: **do I have an upload in progress for this file?** The backend finds the `pending` row and calls **`ListParts`** with the upload ID. Say the bucket has parts 1 to 340 of 380: it pre-signs only **341 to 380** and the upload continues from there.

> [!NOTE]
> After a refresh the browser no longer has the file, so the user picks it again, and you should check it is the same one. `ListParts` returns at most 1,000 parts per page.

In the demo, a 2 GB file becomes **125 parts of 16 MB**, five in flight: a grid with grey squares waiting, blue uploading and green done. Progress and time remaining are computed from finished parts, so they do not jump. The network panel shows 125 `PUT`s to the bucket's domain, none to the API, then one call to the API to complete.

Next: [downloads and cost](./24.1-downloads-and-cost.md).
