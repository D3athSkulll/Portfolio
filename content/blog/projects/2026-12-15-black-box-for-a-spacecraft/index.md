---
title: "A Black Box for a Spacecraft: cFS, C, Rust and FFI"
date: 2026-12-15
slug: black-box-for-a-spacecraft
summary: Build a flight recorder for NASA's core Flight System in C, then teach it to investigate incidents in Rust. A project series for students.
tags: [flight-software, cfs, c, rust, embedded]
draft: false
---

## What we're building

When an aircraft has a bad day, investigators reach for the black box. In this series you'll build one for a spacecraft.

It runs inside NASA's **core Flight System** (cFS), the open-source framework behind dozens of real missions. You'll write it in two halves:

1. A **recorder in C**, which listens to the events that other flight applications report, remembers the recent ones, and saves them when something goes wrong.
2. An **investigator in Rust**, which reads those records across a foreign function interface (FFI), works out what happened, and tells the ground.

![Events flow from other cFS apps to the Black Box, then to the Incident Analyzer and the ground](./images/blackbox-pipeline.svg)

*The finished system. Purple is what you build in Part C, orange is what you add in Part D.*

### Following one incident through the picture

Here is the kind of story it is meant to tell. The spacecraft and the fault are made up; the path through the picture is the design.

1. **Something happens.** A power app notices a low battery and reports it. A camera app reports that it is switching off. A storage app complains that a write failed. None of them knows the Black Box exists. They report **events**, as every cFS app does.
2. **The Black Box listens.** It receives those events over the **Software Bus**, the message system that every app shares. A table of settings says which ones are worth keeping.
3. **It remembers.** The newest records stay in a fixed-size store in memory. When the store is full, the oldest record makes room.
4. **A critical event arrives.** The Black Box saves what led up to it and what came right after, so that later chatter can't push the interesting part out.
5. **The Analyzer investigates.** It reads the records through the C library and looks for patterns: which app complained most, what repeated, what came first.
6. **The ground hears about it.** People get a short report, and the saved file if they want every line.

### Why two programs instead of one

**Recording** and **judging** are different jobs with different risks. The recorder should be small, dull and hard to break, because it is the last witness. The analyzer is where clever rules live, and clever rules change often. Keeping them apart means you can rewrite the second without endangering the first.

It is also why the two are in different languages. C is what cFS is written in. Rust checks many memory mistakes before the program runs, which suits code that takes a pile of records apart. The line between them, marked **FFI**, is where one language calls the other, and learning to do that safely is half of Part D.

## The four parts

| Part | You will | Kind of reading |
|---|---|---|
| **A. Before You Touch the Code** | Learn what flight software is and how careful people write C | Sit back and read |
| **B. Getting cFS to Talk** | Build cFS, boot it and send it commands | Hands on |
| **C. Build a Black Box in C** | Write a library and an app, commit by commit | A full project |
| **D. Teach It to Investigate, in Rust** | Add a Rust module that uses your C one | A full project |

The parts build on each other. **A** is reading, **B** gets a real system running on your machine, and **C** and **D** are each a project of their own. If you already build cFS, you can start at C.

All four parts are available.

## What you need to know

You should be able to read a little code in some language. C gets a short warm-up in Part C and Rust in Part D. You don't need to know anything about spacecraft. That's what Part A is for.

## Start here

- [Part A: Before You Touch the Code](./01-before-you-touch-the-code.md)
- [Part B: Getting cFS to Talk](./02-getting-cfs-to-talk.md), if you want to get your hands on it first
- [Part C: Build a Black Box in C](./03-build-a-black-box-in-c.md), if cFS already runs on your machine
- [Part D: Teach It to Investigate, in Rust](./04-teach-it-to-investigate-in-rust.md), once the Black Box exists (you can also start from the tag `part-c-done`)
- [Appendix: Where to Go Next](./05-appendix-where-to-go-next.md), improvements and new module ideas
