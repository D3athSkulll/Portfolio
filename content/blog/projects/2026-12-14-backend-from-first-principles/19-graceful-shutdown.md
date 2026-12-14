---
title: 19. Graceful shutdown
---

*Video: [19. Graceful Shutdown](https://www.youtube.com/watch?v=6rfBgphiCWM) (36 min)*

## The problem

Your server is processing a **critical payment transaction**, and someone pushes to production. The server has to restart. Zero-downtime deployment keeps the old server running until the new one is ready for traffic, but at some point the old one **has to stop**.

What happens to the payment at that moment? Is it lost? Is the customer charged twice because of a race? The problem has existed as long as servers have, and the answer is **graceful shutdown**: stop the server gracefully, not abruptly.

Put simply, we teach the back end **good manners**. It should not slam the door when it is time to leave. It finishes its conversations, says goodbye to the guests, cleans up after itself and then closes the door. The result is a better user experience and no data corruption, lost transactions or surprise refunds.

## Process lifecycle

Your back end runs as a **process** on a server, as everything running on an operating system does. Like living things, a process has a **life cycle**: it is born when it starts, lives while it executes and dies when it is terminated.

When the operating system wants your application to stop, it does not simply pull the plug. It follows an **established protocol**, like a conversation:

> "It's time for you to stop." "Okay, give me a few seconds, then stop me."

## Signals

Programs do not exchange sentences; this conversation happens through **signals**. Signals are part of **Unix** operating systems (Linux and macOS, which covers nearly all servers) and are a form of **inter-process communication (IPC)**.

Your application **registers handlers**: code that waits for particular signals. In effect it tells the operating system, "when you want me to stop, send me this specific message, and I will stop using these steps."

| Signal | Meaning | Who usually sends it | Can your code catch it? |
| --- | --- | --- | --- |
| `SIGTERM` | **terminate**, a polite request | programs: Kubernetes, systemd, PM2 | yes |
| `SIGINT` | **interrupt** | a person pressing **Ctrl+C** | yes |
| `SIGKILL` | **kill**, immediately | the system, as a last resort | **no** |

**`SIGTERM`** is a gentle nudge, a tap on the shoulder: "excuse me, could you please finish up and leave?" Your application gets a **window** of a few seconds to complete what it is doing. An HTTP back end may be handling 10 requests or 600 at that moment. It should (1) finish existing requests, (2) clean up resources and (3) exit.

**`SIGINT`** is the **user-initiated** version. It needs a key press, so you mostly meet it in development. **Handle it exactly like `SIGTERM`.** Whether a human on a laptop or a process manager on an EC2 instance asks, the intention is the same: shut down cleanly.

**`SIGKILL`** **cannot be caught and cannot be ignored**. No handler runs, no cleanup happens; the process just stops. It is the nuclear option, pulling the power plug instead of choosing "shut down". If you do not respect the polite signals, you eventually get this one and lose the chance to clean up.

<div class="prose-diagram"><img src="./images/19-signals.svg" alt="From the video: SIGTERM and SIGINT reach your handlers and allow a clean exit, while SIGKILL stops the process with no chance to react" /></div>

> [!NOTE]
> The video lists PM2 among the senders of `SIGTERM`. By default PM2 actually sends **`SIGINT`** and follows with `SIGKILL` after only 1.6 seconds (`kill_timeout`). Handling both signals, as the video advises, covers it, but raise that timeout.

## Step 1: connection draining

Picture a restaurant at closing time. The owners do not switch off the lights and throw you out. First, someone at the door **stops letting new customers in**. Then they tell the people already eating that they have 15 or 20 minutes: finish your meal, pay the bill and go.

For a server that is **connection draining**:

1. **Stop accepting** new connections and requests.
2. **Finish the in-flight requests**, the ones already being processed.
3. **Close**.

<div class="prose-diagram"><img src="./images/19-drain.svg" alt="From the video: on the shutdown signal the server refuses new requests, lets in-flight ones finish, and after the timeout cuts whatever is left" /></div>

The details depend on what you are draining:

| System | What draining means |
| --- | --- |
| HTTP server | refuse new requests, let in-flight ones complete |
| Database | finish running queries and transactions, start no new ones, then close |
| WebSocket server | **tell the clients** you are closing, then close the sockets |

### The timeout

You cannot wait as long as requests like. There has to be a hard limit, commonly **30 seconds**, sometimes 60. With no new work arriving, that is usually plenty; anything still running when it expires is **forcibly stopped**.

Choosing it is a design decision. **Too short** and you interrupt legitimate work. **Too long** and shutdown is sluggish, which slows deployments. It depends on your typical request duration and operational needs; WebSockets and other long-lived connections need separate thought.

Draining also has to coordinate with the **load balancer**, **health checks** and **service discovery** (the mechanism by which your services find each other), which means registering and deregistering properly.

> [!WARNING]
> My addition, three things that commonly undo all this in containers:
>
> - **The platform has its own limit.** Kubernetes sends `SIGKILL` after `terminationGracePeriodSeconds` (30 by default), `docker stop` after 10. Your timeout must be **shorter** than theirs.
> - **The load balancer lags.** Kubernetes removes a pod from service **at the same time** as it sends `SIGTERM`, so a few new requests can still arrive. Fail the readiness check first, or wait a few seconds before closing the listener.
> - **The signal may never reach you.** If your container starts the app through a shell or `npm start`, the shell may receive `SIGTERM` and not pass it on. Start the program directly.

## Step 2: resource cleanup

Before leaving your desk you take the coffee cup to the sink. Your application must likewise **release what it acquired**: file handles, network connections, database connections, temporary files, caches.

- **File handles.** A program reaches the file system through handles from the operating system. Never releasing them piles up resources until you run out.
- **Network connections.** All traffic passes through the operating system, which **limits** how many handles and connections one process may hold open.
- **Database transactions.** Each open one must be **committed or rolled back** explicitly. Otherwise you risk inconsistent state, deadlocks or corrupted data.

> [!NOTE]
> A database like Postgres protects itself here: if a connection drops, it **rolls back** the uncommitted transaction. The real danger is work that spans systems, such as a payment provider charging the card and your server dying before recording it. Graceful shutdown cannot save you from a crash or `SIGKILL`, so important operations also need **idempotency keys** and a way to reconcile.

### Release in reverse order

**Clean up resources in the reverse of the order you acquired them.** If you connected to Redis and then to the database, close the database first and Redis second. That way you never remove something that a later component still depends on.

<div class="prose-diagram"><img src="./images/19-reverse.svg" alt="From the video: resources are acquired database first, then workers, then HTTP server, and released in exactly the opposite order" /></div>

## The demo

The code in the video is Go. It registers for the interrupt, waits, then shuts down with a timeout:

```go
ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
// start the server in a goroutine, then:
<-ctx.Done() // wait for the signal
ctx, cancel := context.WithTimeout(context.Background(), DefaultContextTimeout*time.Second)
if err = srv.Shutdown(ctx); err != nil {
	log.Fatal().Err(err).Msg("server forced to shutdown")
}
```

`srv.Shutdown` does three things in order: shuts down the **HTTP server** (the framework stops taking connections and finishes existing ones), **closes the database** pool (TCP connections, one by one, after their queries finish), and **stops the background job server**, which uses Redis. Pressing Ctrl+C gives, with no requests in flight, about a second of:

```text
INF closing database connection pool
INF Stopping background job server
asynq: Starting graceful shutdown
asynq: Waiting for all workers to finish...
asynq: All workers have finished
asynq: Exiting
INF server exited properly
```

Two things on screen are worth noticing, because they differ from the advice given:

> [!WARNING]
> - The code registers only `os.Interrupt`, which is `SIGINT`. A deployment system sending **`SIGTERM`** would kill this program with no cleanup. Add `syscall.SIGTERM`.
> - The **database is closed before the job workers stop**, so a job still running could find its database gone. By the reverse-order rule, stop the workers first.

My corrected version, with both fixed:

```go
func serve(ctx context.Context, srv *http.Server, ln net.Listener, timeout time.Duration, cleanup ...func()) error {
	failed := make(chan error, 1)
	go func() {
		if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
			failed <- err
		}
	}()

	select {
	case err := <-failed:
		return err
	case <-ctx.Done(): // a signal arrived
	}
	log.Println("shutting down: no new connections, finishing in-flight requests")

	deadline, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	err := srv.Shutdown(deadline) // connection draining
	if err != nil {
		srv.Close() // time is up: cut what is left
	}

	// Release resources in the reverse of the order they were acquired.
	for i := len(cleanup) - 1; i >= 0; i-- {
		cleanup[i]()
	}
	return err
}

func main() {
	// SIGINT is Ctrl+C. SIGTERM is what Kubernetes, systemd and Docker send.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// ... open the database, start the job workers, build mux, listen on ln ...

	// Listed in the order acquired; serve releases them last to first.
	if err := serve(ctx, &http.Server{Handler: mux}, ln, 25*time.Second, closeDB, stopJobs); err != nil {
		log.Fatal(err)
	}
	log.Println("server exited properly")
}
```

> [!NOTE]
> Go's `Shutdown` does not wait for **hijacked** connections such as WebSockets. Close those yourself, as the table above describes.

You will usually use what your framework provides, in Node, Go, Rust or Python. What matters is understanding what a graceful shutdown does and why.

## Recap

- A process has a life cycle, and the operating system asks it to stop with signals.
- `SIGTERM` (programs) and `SIGINT` (Ctrl+C) can be handled; `SIGKILL` cannot.
- Drain: stop accepting, finish in-flight work, close, with a timeout.
- Release resources in reverse order of acquisition.
