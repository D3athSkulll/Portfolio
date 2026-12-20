---
title: "C. Build a Black Box in C"
---

In Part B you visited cFS. Now you move in and add a room.

By the end of this part you will have written, in C, a **library** that holds a ring of recent events and an **app** that listens to everything the rest of the system reports, takes commands, sends telemetry, reads its settings from a table, and saves the recent past to a file when something goes wrong. You will have tested it without booting anything. Nineteen commits take you there, from an empty folder to the finished recorder.

![The Black Box: app and library, with events flowing in and a file flowing out](./images/bb-overview.svg)

## The road

Each chapter adds one idea, and ends with something you can run.

| Chapter | You build | You learn |
|---|---|---|
| [C1. Just Enough C](./03.1-just-enough-c.md) | nothing yet, only snippets | the C ideas the project leans on |
| [C2. Two Empty Modules](./03.2-two-empty-modules.md) | a library and an app that do nothing | how cFS finds and starts a module |
| [C3. Listening to Events](./03.3-listening-to-events.md) | an app that hears every event | registering, pipes, subscriptions |
| [C4. Remembering](./03.4-remembering.md) | a ring buffer in the library | fixed memory, wrap-around, locks |
| [C5. Orders From the Ground](./03.5-orders-from-the-ground.md) | commands and housekeeping | checking input, telemetry, the scheduler |
| [C6. Settings in a Table](./03.6-settings-in-a-table.md) | a table you can change while it runs | load, validate, activate |
| [C7. Saving to a File](./03.7-saving-to-a-file.md) | a recording on disk, with a header and a checksum | OSAL files, trust, snapshots |
| [C8. Capturing a Fault](./03.8-capturing-a-fault.md) | an automatic capture around a fault | state machines, sequence gaps, feedback |
| [C9. Testing the Black Box](./03.9-testing-the-black-box.md) | unit tests with cFS's stubs | tests that can fail |

If your C is rusty, start at C1. If you've written C before, skim it and start at C2.

## How to follow the commits

The finished code is a branch of a fork of cFS, with one commit for each step, and each chapter links the commits it covers. The commits have titles with numbers, like `07 Ring Buffer In The Library`, so that the order is obvious.

The way to use them is the way the chapters are written. First, the chapter says what the step should do and asks you to try it. Then it builds the code up in the text, and shows the output you should see. At the end there is a link to the commit, so that you can compare it with what you wrote. If yours works and differs, it's fine: the commit is *a* solution.

The commits also carry comments that explain why a line is the way it is, and which rule of C safety a line is following. Each comment is tagged with the step and its number in that step, like `(8.13)`, so that you can tell what was written first. The chapters don't repeat those comments. They tell the story in sentences, and the comments are there for when you open the code itself.

Set up as chapter C2 says (`git checkout 91e7833`, a branch of your own, and the author's branch fetched) and you can compare your tree with any step of the finished work.

## The rules in the margin

Part A introduced the ten rules of Power of 10 and the JPL C standard. In this part you'll meet them *in use*, not as a list. When a function is split because it's over sixty lines, that's Power of 10 rule 4. When a return value is cast to `(void)`, that's rule 7. When a command's length is checked before its content is read, that's JPL rule 15. The chapters name the rule where it's applied, and the glossary in A7 has the rest.

## Tasks and Big Tasks

Throughout the chapters you will find **Tasks**: small experiments of a few minutes, with the answer in a folded box below. Try before you open the box. A **Big Task** is longer, closer to an evening: for example the reader program for the saved file in C7. They're optional, but the project makes much more sense if you do at least some of them. Several ask you to break the code on purpose. That's deliberate, because flight software is learnt from the ways it fails.

## What you need

Everything from Part B, and nothing else: a Linux machine, a C compiler, git, make and CMake. The commands were run as shown, on the cFS `dev` branch at commit `91e7833`, which the first chapter of the project pins. One tool you used in B4 comes back, `cmdUtil`, together with `tlm_recv`.

**Next:** [Chapter C1](./03.1-just-enough-c.md) is a quick tour of the C that the project uses. If you already know it, [chapter C2](./03.2-two-empty-modules.md) starts the building.
