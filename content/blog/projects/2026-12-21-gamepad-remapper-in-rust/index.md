---
title: "Build a Gamepad Remapper in Rust: evdev, uhid and a Window to Watch It"
date: 2026-12-21
slug: gamepad-remapper-in-rust
summary: Turn any Linux controller into a virtual one you can reshape, in Rust, one tested commit at a time. Reads real devices with evdev, becomes a new gamepad through uhid, and ends with a window where you click a button and press a key to remap it.
tags: [rust, linux, systems, gamepad, evdev, uhid]
draft: false
---

My gamepad is a Kreo, and to Linux it says it is an Xbox 360 pad. That is a polite lie that thousands of cheap controllers tell, and it works until you want something the lie cannot cover: a different button layout, a button that moves when you click it, a second device merged in, paddles that are really a keyboard, a gyro that is really a mouse.

In this tutorial you build a program that sits between the real pad and the game. It grabs the real devices, keeps its own picture of "the controller", and shows the kernel a **brand new virtual gamepad** that follows the open [SInput](https://docs.handheldlegend.com/s/sinput) layout. In the end it has a window like this one, where you click **B**, press any key on any device, and that key is now B:

![The remapper window with B outlined in orange, waiting for a key](./images/gui-learning.png)

*The finished program on a real Kreo pad. The orange outline says "I am listening for B". Nothing in this picture is mocked up.*

The device layout is the open SInput protocol; everything else, the code, the tests, the window and the click to remap part, is built here from scratch, step by step.

## How this tutorial works

It is a project in **17 commits**, and every commit is one step you can build and try. The repository is [Popocatepetll/gamepad-remapper-rs](https://github.com/Popocatepetll/gamepad-remapper-rs); each step ends with a link to its commit, so if you get stuck you can compare your file with mine.

I do not want you to copy code from a page. Each step starts with an **Assignment**, gives you the idea behind it and the hints you need, and only then shows how I did it, often after the test that proves it. Where there is a **Task** you can do in five minutes, and a **Big Task** where you go on your own, the answer is in a drop-down.

Two rules shaped the whole project, and you will see them again and again:

1. **Keep the code that makes bytes apart from the code that touches the system.** A function that turns a button into a bit can be tested on any machine. A function that talks to `/dev/uhid` cannot. So there are very few of the second kind, and many tests of the first.
2. **Test the real thing against a real consumer.** Unit tests tell you the bytes are what you meant. Only a real pad, and a real reader of the virtual one, tell you what you meant was right. Both kinds of tests found bugs in this project, and I will show you each.

## The road

| Chapter | Commit | What you can try after it |
|---|---|---|
| [1. How Linux sees a gamepad](./01-how-linux-sees-a-gamepad.md) | 01 | the picture in your head, then `cargo run -- x.json` |
| [2. Words, a memory and a settings file](./02-words-and-settings.md) | 02, 03 | `cargo test`; break a config and read the error |
| [3. The bytes a game reads](./03-the-bytes-a-game-reads.md) | 04 | tests with bytes decoded by hand |
| [4. Listening to a real gamepad](./04-listening-to-a-real-gamepad.md) | 05, 06 | `watch` your own pad; the 64 byte report changes as you press |
| [5. Waiting, and a virtual controller](./05-the-virtual-controller.md) | 07, 08 | a new gamepad appears in your system |
| [6. Unplug, plug back in, and a fake pad](./06-unplug-and-plug-back-in.md) | 09, 10 | the pad returns by itself; test with no hardware |
| [7. A window to watch it](./07-a-window-to-watch-it.md) | 11, 12, 13 | see the pad move, and a bug the window finds |
| [8. Remap in the window](./08-remap-in-the-window.md) | 14, 15, 16 | click a button, press a key, save, reset |
| [9. Looking back](./09-looking-back.md) | 17 | the docs, what was and was not tested, where next |

## What you need

- **Linux**, with a gamepad of any kind (an Xbox style one is easiest, and the kernel treats most cheap ones as that). If you have none, chapter 6 builds a fake one.
- **Rust**. The first six chapters need 1.85 or newer (edition 2024); the window in chapters 7 and 8 uses `eframe`, which asks for 1.95. `rustup update` takes care of it, and `cargo --version` tells you where you are.
- **Kernel headers** for one file, `linux/input-event-codes.h` (`linux-api-headers` on Arch, `linux-libc-dev` on Debian and Ubuntu). A build script reads it.
- Permission to create virtual devices: `/dev/uhid`, which chapter 5 shows how to open up for your user.
- Comfort reading Rust. I explain the less common features (`repr(C)`, `unsafe`, `try_from`) where they first appear. If you have never written Rust, work through the first chapters of the [Rust book](https://doc.rust-lang.org/book/) and come back.

You do **not** need to know anything about HID, USB, evdev or kernel drivers. That is what the first chapter is for.

## Start here

[Chapter 1: How Linux sees a gamepad](./01-how-linux-sees-a-gamepad.md)
