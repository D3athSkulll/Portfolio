---
title: "D. Teach It to Investigate, in Rust"
---

In Part C you built a witness. It sees everything the other apps report, keeps the last 128 events, and saves them to a file when something goes wrong. What it doesn't do is *think*. After a fault, a person still has to read a hundred lines of events and work out who started it.

In this part you'll build the one who does the reading: the **Incident Analyzer**. It is half C and half **Rust**, and the two halves call each other. By the end, when Black Box saves a capture, the Analyzer will wake up on its own, look at the records, name the app that started the trouble, write a report to a file, and tell the ground in one event. You'll also have a small program that runs on your laptop and reads a saved Black Box file. Twelve commits take you there, after two chapters of preparation.

![The Analyzer: a C app that copies Black Box's ring, hands it to the Rust core, which writes a report file](./images/an-overview.svg)

*The finished system. The C app deals with cFS. The Rust core does the thinking, and calls back into C when it needs to write or speak.*

## Why Rust, and why it isn't trivial

C trusts you. If you read one element past the end of an array, C reads it, and the spacecraft discovers the mistake later, somewhere else. Rust checks many of those mistakes *before the program runs*. It tracks who owns each piece of memory, who is borrowing it, and for how long, and a program that gets this wrong doesn't compile. For code that takes apart a pile of records that came from somewhere else, that is a good deal.

But a cFS app is not a Rust program. It is a C program that the operating system loads, and it must call C functions (to read the ring, to send an event, to write a file) and be called by C. Everything in this part that is difficult is on that line between the two languages, the **foreign function interface**, or **FFI**. Rust's promises stop at the line, and you have to keep them yourself. That is what the keyword `unsafe` is for, and chapter D2 introduces it on a toy before it touches flight code. You don't need to know Rust, or `unsafe`, or FFI. You'll learn all three here, in that order, with the compiler as your teacher.

## The road

| Chapter | You build | You learn |
|---|---|---|
| [D1. Just Enough Rust](./04.1-just-enough-rust.md) | nothing yet, only snippets | ownership, borrowing, `Option`, `Result`, what `cargo` does |
| [D2. Crossing the Border](./04.2-crossing-the-border.md) | a toy: Rust library, C caller, three ways to break it | what FFI is, ABI, raw pointers, why it is delicate |
| [D3. Rust Comes Aboard](./04.3-rust-comes-aboard.md) | an empty Analyzer app, then a Rust library it calls | `no_std`, static libraries, calling Rust from C |
| [D4. One Record, Two Languages](./04.4-one-record-two-languages.md) | the Black Box record, written again in Rust | `repr(C)`, padding, compile-time asserts |
| [D5. Fencing Off the Dangerous Parts](./04.5-fencing-off-the-dangerous-parts.md) | Rust reads the ring through the library | `unsafe`, safe wrappers, slices |
| [D6. Looking for Trouble](./04.6-looking-for-trouble.md) | who complains most; bursts and repeats | `Option`, closures, fixed-size data, no heap |
| [D7. The Timeline and the Report](./04.7-the-timeline-and-the-report.md) | the trigger, a timeline, a report file, an incident event | const generics, traits, calling variadic C, `Result` |
| [D8. Rules and Wake-Ups](./04.8-rules-and-wake-ups.md) | rules in a table; waking when Black Box saves | enums, validating, feedback loops |
| [D9. Wreckage and Proof](./04.9-wreckage-and-proof.md) | `bbdump`, and tests for everything | parsing untrusted bytes, `cargo test`, faking C |

If you already write Rust, skim D1. If you have never seen it, read D1 in one sitting with the snippets open in a terminal. D2 is for everybody: it is the chapter the rest rests on.

## How to follow the commits

It works as in Part C. The finished code is the branch `final` in the same fork, with one commit per step and numbered titles like `05 Who Is Complaining The Most`. Every step is an **assignment** with the same shape:

1. The chapter explains what you need to know first, with small programs you can run.
2. **The assignment** lists what your code should do, sometimes with a hint.
3. **Check your work** says what to build and run, and the output you should see.
4. **Code review** opens the author's commit on GitHub, and **Patch** is the same commit as a file you can apply with `git apply` (see [Part C's introduction](./03-build-a-black-box-in-c.md) for how).
5. A walk through the author's solution explains the decisions in it.

Comments in the code carry tags with the part's letter, the step and a number, like `(D5.17)`. They are there for when you open the code. The chapters don't quote them, they tell the story in sentences.

Part D starts exactly where Part C stops. The tag `part-c-done` marks that commit, so you can follow this part on its own:

```bash
git checkout part-c-done
git switch -c my-analyzer
git fetch origin final
```

After committing step *k* of 12, this should print nothing, or only differences in wording of comments:

```bash
git diff HEAD origin/final~$((12 - k))
```

## The rules in the margin, again

The same rules of Power of 10 and the JPL standard apply to the Rust half, in a different spelling. *No heap after start-up* (rule 3) becomes fixed-size buffers and a `no_std` library. *Check every return value* (rule 7) becomes `Option` and `Result`, which the compiler won't let you ignore. *Short functions* (rule 4) stay exactly as they were. The chapters name the rule when a line is following one, and also say where Rust makes a rule unnecessary and where it can't help you at all, which is the border.

## Tasks and Big Tasks

As in Part C: a **Task** is a few minutes with a folded answer, a **Big Task** is an evening. Several ask you to break the code on purpose, because that is how you find out what the compiler is protecting you from.

## What next

The [appendix](./05-appendix-where-to-go-next.md) is a list of improvements to the Analyzer and ideas for new modules, for when you finish.

## What you need

Everything from Part C: a Linux machine, git, make, CMake and a C compiler, and the Black Box built and booting. One new tool is added in the next chapter, **Rust** itself, installed with `rustup`. The commands were run as shown, on the cFS `dev` branch plus the Part C commits, with Rust 1.98 (stable).

**Next:** [Chapter D1](./04.1-just-enough-rust.md) installs Rust and covers the language ideas the project leans on. If you know Rust already, [chapter D3](./04.3-rust-comes-aboard.md) starts the building, though D2 is worth reading either way.
