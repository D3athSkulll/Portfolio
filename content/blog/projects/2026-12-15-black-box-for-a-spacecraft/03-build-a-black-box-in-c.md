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

The finished code is a branch of a fork of cFS, with one commit for each step, numbered in order, like `07 Ring Buffer In The Library`. Each step in the chapters is an **assignment**, and every assignment has the same shape:

1. First, the chapter explains what you need to know for the step, with small programs you can run.
2. Then comes **the assignment**: a short list of what your code should do, sometimes with a hint.
3. **Check your work** says what to build and run, and what you should see if it works.
4. Two buttons follow. **Code review** opens the author's commit for that step on GitHub, so that you can compare. **Patch** is the same commit as a file you can apply.
5. Last, a walk through the author's solution, explaining the decisions in it.

Try each assignment before you read the solution. If yours works and differs, that's fine: the commit is *a* solution, not *the* one.

The commits carry comments that explain why a line is the way it is, and which rule of C safety it follows. Each comment is tagged with the step and its number in that step, like `(8.13)`, so you can tell when it was written. The chapters don't quote them one by one, they tell the story in sentences, and the comments are there for when you open the code.

### When you're stuck: the patch

Set up as chapter C2 says: `git checkout 91e7833`, a branch of your own, and the author's branch fetched. If a step defeats you, or you'd rather read than type, you can take the author's version of it. A patch is a step's changes as text, and git can apply it to your tree:

```bash
curl -sL https://github.com/Popocatepetll/cFS/commit/<hash>.patch | git apply
git status
```

The **Patch** button under each assignment is that URL. `git apply` changes the files without committing, so you can read what it did (`git diff`), build it, and commit it yourself. New files arrive untracked, so add them first: `git add -A && git commit -m "08 Take Orders From The Ground"`. It only applies cleanly if your tree is the same as the author's after the *previous* step. If yours has drifted, start that step from the author's previous commit instead: `git checkout -B my-black-box <hash of the previous step>`, then apply.

## The rules in the margin

Part A introduced the ten rules of Power of 10 and the JPL C standard. In this part you'll meet them *in use*, not as a list. When a function is split because it's over sixty lines, that's Power of 10 rule 4. When a return value is cast to `(void)`, that's rule 7. When a command's length is checked before its content is read, that's JPL rule 15. The chapters name the rule where it's applied, and the glossary in A7 has the rest.

## Tasks and Big Tasks

Throughout the chapters you will find **Tasks**: small experiments of a few minutes, with the answer in a folded box below. Try before you open the box. A **Big Task** is longer, closer to an evening: for example the reader program for the saved file in C7. They're optional, but the project makes much more sense if you do at least some of them. Several ask you to break the code on purpose. That's deliberate, because flight software is learnt from the ways it fails.

## What you need

Everything from Part B, and nothing else: a Linux machine, a C compiler, git, make and CMake. The commands were run as shown, on the cFS `dev` branch at commit `91e7833`, which the first chapter of the project pins. One tool you used in B4 comes back, `cmdUtil`, together with `tlm_recv`.

**Next:** [Chapter C1](./03.1-just-enough-c.md) is a quick tour of the C that the project uses. If you already know it, [chapter C2](./03.2-two-empty-modules.md) starts the building.
