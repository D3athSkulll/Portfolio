---
title: "A. Before You Touch the Code"
---

## Why read first?

You could skip straight to the build. But flight software is written in a way that looks strange until you know why: fixed-size arrays where you'd expect a list, loops with limits that can't possibly be reached, and error checks on calls that "never fail".

None of that is habit or nostalgia. This part explains where it comes from, so that when you write your own module in Part C, you'll make the same choices on purpose.

It is written to be read in order, like the opening of a book. It assumes you can read a little code and know nothing about spacecraft. Don't worry if words like "mutex" or "telemetry" mean nothing to you yet. Each is explained when it matters, and they are all gathered in the [glossary](./01.7-glossary.md).

> **Worth reading:** [Developing software for the space shuttle](https://www.nasa.gov/wp-content/uploads/static/history/computers/Ch4-5.html), a chapter from NASA's history *Computers in Spaceflight*. It tells how the Shuttle's software was specified, built and tested, and why that was so hard.

## Three names before you start

You will meet these from the first chapter. A sentence each is enough for now.

- **cFS**, the core Flight System, is NASA's open-source foundation for flight software. It is what you will build on. [Chapter A3](./01.3-meet-cfs.md) introduces it properly.
- An **app** is one program running inside cFS, with one job. A spacecraft runs many at once.
- The **Software Bus** is how apps talk: one posts a message, and every app that asked for that kind of message gets a copy.

And the project itself: the **Black Box** is the app you will write, a flight recorder that keeps the story of what happened on board.

## The road through this part

Each chapter answers one question, and each answer raises the next.

| Chapter | The question it answers |
|---|---|
| [A1. Software That Can't Phone Home](./01.1-software-that-cant-phone-home.md) | What is flight software, and how do you talk to it? |
| [A2. When a Bug Can Hurt Someone](./01.2-when-a-bug-can-hurt-someone.md) | What happens when it goes wrong, and how do engineers plan for that? |
| [A2.1 War Stories](./01.2.1-war-stories.md) | What has actually gone wrong? |
| [A3. Meet cFS](./01.3-meet-cfs.md) | Does every mission write all this from nothing? |
| [A4. Looking Under the Hood](./01.4-looking-under-the-hood.md) | How does cFS work inside? |
| [A5. Ten Rules to Write C By](./01.5-ten-rules-to-write-c-by.md) | How do you write code that deserves to fly? |
| [A6. How JPL Writes C](./01.6-how-jpl-writes-c.md) | What changes when many tasks run at once? |

## Playgrounds

Where you see **▶ Run it in your browser**, the program opens in [Compiler Explorer](https://godbolt.org), already set up to run. Nothing to install. The output is in the panel on the right.

Don't only run it. Change a number, break a line, predict what will happen and see whether you were right. That is where the learning is. The **Try it** notes give you somewhere to start.

## About the code links

As you read, you'll find links into real cFS source code. Click them. You aren't expected to understand every line. Seeing that the ideas exist in real files is the point.

The code lives in two kinds of place:

- [**The fork we'll work in**](https://github.com/Popocatepetll/cFS/tree/91e78332e3ce88cbd08978deced0f5bb3a01a6bf/) holds the top-level files: the build setup, the mission configuration and the README.
- **The NASA repositories** hold the framework and the apps. cFS pulls them in as **git submodules**, which are pointers from one repository to an exact commit in another. In the fork's [`apps/`](https://github.com/Popocatepetll/cFS/tree/91e78332e3ce88cbd08978deced0f5bb3a01a6bf/apps) folder they show up as folders with a commit number, and clicking one takes you to NASA's repository.

Every link points at a fixed commit, so the line numbers will still be right when the projects move on.

## Tasks

Most chapters end with a **Task**. Try it before you open the solution. It's far more useful to be wrong for five minutes than to nod along.

**Next:** [Chapter A1](./01.1-software-that-cant-phone-home.md) starts with a robot you can never touch again.
