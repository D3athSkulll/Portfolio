---
title: 3. What is a backend?
---

*Video: [What is a Backend, how do they work and why do we need them?](https://www.youtube.com/watch?v=6Ss4dJD9Kzg) (19 min)*

Picture it. In the traditional definition, a backend is **a computer listening for requests** (HTTP, WebSocket, gRPC or another kind) on an **open port**, such as 80 or 443, that is reachable over the internet, so that clients can connect to it, send it data or receive data.

We call it a **server** because it *serves* content: static files such as images, JavaScript and HTML, or JSON. It also accepts data when a client sends some.

That is a fair definition. To really see it, follow one request through the physical components.

## How a request reaches a backend

The demo is a small Node server deployed on AWS. Opening `https://backend-demo.example.com/users` in a browser returns a list of users as JSON. With the Network tab open (cache disabled, so you see the real status code), you get a `200 OK` with `Content-Type: application/json`.

Between typing that address and getting the answer, the request makes these hops:

<div class="prose-diagram">
<img src="./images/03-request-path.svg" alt="From the video: browser to DNS, then firewall, EC2 instance, nginx and the Node server on port 3001" />
</div>

*The video's domain and IP address are replaced with placeholders throughout.*

### Hop 1: DNS

The first thing you see is a domain name, here with a subdomain, so the first stop is DNS. DNS is a large topic; very briefly, it holds **records**:

| Record | Points a name at |
|---|---|
| `A` | an IP address |
| `CNAME` | another domain or subdomain |

The demo has one `A` record for the backend subdomain and another for the frontend, both pointing at the **same** IP address. That is the public IP of an EC2 instance, a rented computer in AWS.

### Hop 2: the firewall

Before the request gets into the machine it passes through AWS's firewall, configured here as a **security group**. It lists which ports are reachable from the internet:

| Port | Protocol | Used for |
|---|---|---|
| 22 | SSH | logging in to the machine |
| 443 | HTTPS | encrypted web traffic |
| 80 | HTTP | plain web traffic |

If 80 and 443 are not allowed, AWS blocks the request right there and it never reaches your server.

> [!NOTE]
> When a freshly deployed app "doesn't respond" but works fine on the machine itself, check this before you check your code.

### Hop 3: the reverse proxy

Now the request is inside the instance. The first thing to meet it is a **reverse proxy**: a server that sits in front of other servers, so that redirects and configuration live in one central place instead of in every server. The demo uses **nginx**:

```nginx
server {
    server_name backend-demo.example.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    listen 443 ssl;                  # managed by Certbot
    ssl_certificate     /etc/letsencrypt/live/backend-demo.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/backend-demo.example.com/privkey.pem;
}

server {
    listen 80;                       # plain HTTP is sent on to HTTPS
    server_name backend-demo.example.com;

    if ($host = backend-demo.example.com) {
        return 301 https://$host$request_uri;
    }
    return 404;
}
```

Read it as three statements:

1. **`server_name`**: these rules are for requests to this subdomain.
2. **Port 80 redirects to 443.** **Certbot** obtains the SSL certificate and wrote these lines automatically.
3. **`proxy_pass`**: forward the request to port 3001 on this same machine.

<div class="prose-diagram">
<img src="./images/03-reception.svg" alt="My analogy: nginx is the receptionist who reads who you came to see and sends you to the right room" />
</div>

### Hop 4: your server

The final hop is the Node process listening on port 3001. It is kept running by **PM2**, a process manager; `pm2 list` shows two processes on the machine, `backend` and `frontend`.

You can confirm the last hop by asking from inside the instance:

```bash
curl http://localhost:3001/users
```

The same response comes back. From the server's point of view it is just running on `localhost`. DNS, the firewall and nginx are what carry the internet to it, which is why the code you run locally at `localhost:3001/users` behaves the same once deployed.

## Why do we need a backend?

You are scrolling Instagram, you see a friend's post and tap **like**. Your friend gets a notification. What happened in between?

<div class="prose-diagram">
<img src="./images/03-like.svg" alt="From the video: the like travels to a server, which identifies you, saves the like and notifies your friend" />
</div>

1. The app sends a request to a server.
2. The server works out who you are.
3. It **persists** the like, usually in a database.
4. It finds who owns the post.
5. It triggers a notification to that person's phone.

Your app is customised to you, and your friend's to them. Each of you sees only what is meant for you. But *something* has to hold everyone's information and state, so that an action by one user can affect another. That something is a centralised computer.

Strip the backend's job down to one word and the word is **data**: fetching it, receiving it, persisting it, and every action that deals with it.

## So why not do it all in the frontend?

Your phone or laptop is a computer too. Why not connect to the database from there and run all the logic on the user's device? Performance might even be better, since everything is distributed. It is an excellent question, and answering it means looking at how a frontend actually runs.

### How a frontend works

The second demo is a Next.js app on the **same** EC2 instance. The path is nearly identical: DNS, then firewall, then nginx, which this time forwards the frontend subdomain to port **3000**.

What differs is what comes back. The browser first receives an HTML document, then fetches everything it references in separate requests: CSS, JavaScript, fonts, images. With the CSS it can **paint** the page. With the JavaScript it **hydrates** the page, attaching event listeners so that buttons start working. Click one in the demo and it takes you to another page, only because that JavaScript was fetched and attached.

Its nginx file (`frontend.conf`) has the same shape as the backend one, with two changes: `server_name` is the frontend subdomain, and `proxy_pass` points to `http://127.0.0.1:3000`.

<div class="prose-diagram">
<img src="./images/03-where-code-runs.svg" alt="From the video: a backend runs code on the server and sends results; a frontend sends code that runs in the browser" />
</div>

That is the key difference:

- **Backend**: you send a request, the *server* runs the logic and sends you the result.
- **Frontend**: the server sends you the code, and *your browser* runs it. The browser is the runtime.

### Four reasons it can't hold backend logic

**1. Security and sandboxing.** A browser downloads code from a stranger's server and runs it on your machine. So it isolates that code from your operating system, processes and file system. It can reach only a limited set of things: the DOM, browser APIs such as local storage and cookies, and some external APIs. Without the sandbox, any website could read your files and send them home. A backend, though, routinely needs files (to write logs) and environment variables.

**2. CORS.** Browsers restrict JavaScript from calling an API on a different origin from the page, unless that API replies with the right CORS headers. A backend often has to call many other services, and you don't control their headers. CORS gets its own treatment later.

> [!NOTE]
> Put precisely: the restriction is the browser's *same-origin policy*, and CORS is the mechanism a server uses to relax it.

**3. Databases.** Server runtimes have native database drivers (`pg` for Postgres, the MongoDB driver) that handle raw sockets, binary data and long-lived connections. Browsers can't do these.

A backend also keeps a **connection pool**: a set of open connections it reuses, because it serves thousands of requests a second and opening and closing one for each would overwhelm the database. If every browser connected directly, every user would hold their own connection and the database would drown.

<div class="prose-diagram">
<img src="./images/03-pool.svg" alt="From the video's explanation: many browsers connecting directly to a database, against a server sharing a small pool" />
</div>

**4. Computing power.** Frontends run on whatever the user owns, possibly a device with 256 MB of RAM and one core. Heavy business logic would lag or crash it. A central server can be given more memory and CPU whenever the load calls for it.

The list could go on. The point is made: even where you *could* push backend logic into the frontend, it is not a good idea.

## Recap

- A backend is a computer listening on an open port, serving and accepting data.
- A request travels DNS, firewall, reverse proxy, then your process.
- Its core job is **data**, and it is central so that users' actions can meet.
- Frontend code runs on the user's machine, inside a sandbox. Backend code runs on yours.
