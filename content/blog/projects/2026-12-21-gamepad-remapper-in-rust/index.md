---
title: "Build a Gamepad Remapper in Rust: evdev, uhid and a Window to Watch It"
date: 2026-12-21
slug: gamepad-remapper-in-rust
summary: Turn any Linux controller into a virtual one you can reshape, in Rust, one tested commit at a time. Reads real devices with evdev, becomes a new gamepad through uhid, and ends with a window where you click a button and press a key to remap it.
tags: [rust, linux, systems, gamepad, evdev, uhid]
draft: false
---

My gamepad is a Kreo, and to Linux it says it is an Xbox 360 pad. That is a polite lie thousands of cheap controllers tell, and it works until you want something the lie cannot cover: a different button layout, a button that moves when you click it, a second device merged in, paddles that Linux shows as a keyboard, a gyro that shows up as a mouse.

In this project you build a program that sits between the real pad and the game. It grabs the real devices, keeps its own picture of "the controller", and shows the kernel a **brand new virtual gamepad** that follows the open [SInput](https://docs.handheldlegend.com/s/sinput) layout. At the end it has a window like this one, where you click **B**, press any key on any device, and that key is now B:

![The remapper window with B outlined in orange, waiting for a key](./images/gui-learning.png)

*The finished program on a real Kreo pad. The orange outline says "I am listening for B". Nothing in this picture is mocked up.*

The device layout is the open SInput protocol. The code, the tests, the window and the click to remap part are built here from scratch, step by step, in Rust, with a real gamepad on the desk and a test at every step that can be run without one.

## The road

Each chapter answers one question, in time for the next.

| Chapter | The question it answers |
|---|---|
| [1. Two doors and a table](./01-how-linux-sees-a-gamepad.md) | What does a gamepad look like to Linux, and what will we build? |
| [2. Words, a memory and a settings file](./02-words-and-settings.md) | How does the program describe a controller, and read what the user wants? |
| [3. The bytes a game reads](./03-the-bytes-a-game-reads.md) | Which bits does a game look at, and how do we know ours are right? |
| [4. Listening to a real gamepad](./04-listening-to-a-real-gamepad.md) | What does my pad say, and how does it become a button press? |
| [5. Waiting, and a virtual controller](./05-the-virtual-controller.md) | How do we wait for many devices, and make a pad out of nothing? |
| [6. Unplug, plug back in, and a fake pad](./06-unplug-and-plug-back-in.md) | What happens when the cable is pulled, and how do we test that? |
| [7. A window to watch it](./07-a-window-to-watch-it.md) | Can we see the pad move, and what does that find? |
| [8. Remap in the window](./08-remap-in-the-window.md) | Can a person remap a button without editing JSON? |
| [9. Looking back](./09-looking-back.md) | What did each chapter give the next one, and what is left? |

## How to follow the commits

The project is **17 commits**, and each is one step you can build and try. The repository is [Popocatepetll/gamepad-remapper-rs](https://github.com/Popocatepetll/gamepad-remapper-rs), branch `main`. Every comment in the code carries a tag like `(7.2)`: the step that wrote it, then a number in the order the comments appear. Each one says what a thing is for or why it is the way it is, and the blog hides the tags in its code blocks, so read them on GitHub. Each commit also has a few review comments pinned to its lines. Every step in the chapters has the same shape:

1. **Knowledge first**: the idea, the system calls and the trap to avoid, before you are asked to write anything.
2. **An assignment**, as a list of exact things to build: names, numbers and the strings the program must print. Where a hint is fair, it is a bullet.
3. **Check your work**: the commands to run and the output you should see, so you can test your own code before you look at mine.
4. **Two buttons** under the step. *Code review* opens my commit on GitHub. *Patch* is the same commit as a `.patch` file.
5. **The code review**: my code, whole functions with their file names, and the decisions behind them.

To apply a patch, from your project folder, **on top of the previous step**:

```bash
curl -sL https://github.com/Popocatepetll/gamepad-remapper-rs/commit/<hash>.patch | git apply
git add -A
git commit -m "05 Listening To A Real Gamepad"
```

A patch applies only on a tree that already has the steps before it. To compare your work with mine, add the repository as a remote, run `git fetch origin main`, and `git diff` against the step you are on.

Two rules shaped the project, and you will see them again and again:

1. **Keep the code that makes bytes apart from the code that touches the system.** A function that turns a button into a bit can be tested on any machine. A function that talks to `/dev/uhid` cannot. So there are few of the second kind, and many tests of the first.
2. **Test the real thing against a real consumer.** Unit tests tell you the bytes are what you meant. Only a real pad, and a real reader of the virtual one, tell you what you meant was right. Both kinds of tests found bugs in this project, and I show you each.

## What you need

- **Linux**, with a gamepad of any kind (an Xbox style one is easiest, and the kernel treats most cheap ones as that). If you have none, chapter 6 builds a fake one.
- **Rust.** Chapter 1 installs it. Chapters 1 to 6 need 1.85 or newer (edition 2024), and the window in chapters 7 and 8 uses `eframe`, which asks for 1.95. `rustup update` takes care of it.
- **Kernel headers** for one file, `linux/input-event-codes.h` (`linux-api-headers` on Arch, `linux-libc-dev` on Debian and Ubuntu). A build script reads it.
- Permission to create virtual devices: `/dev/uhid`, which chapter 5 shows how to open up for your user.
- Comfort reading Rust. I explain the less common features (`repr(C)`, `unsafe`, `try_from`) where they first appear. If you have never written Rust, work through the first chapters of the [Rust book](https://doc.rust-lang.org/book/) and come back.

You do **not** need to know anything about HID, USB, evdev or kernel drivers. That is what chapter 1 is for.

## Tasks and Big Tasks

A **Task** takes a few minutes. The good ones break something on purpose and ask you to predict the result before you run it. A **Big Task** is several steps toward one goal, about an evening's work, and you go on your own. Every Task has its answer in a fold-out solution, and every answer was tried before it was written down.

## Start here

[Chapter 1: Two doors and a table](./01-how-linux-sees-a-gamepad.md)
