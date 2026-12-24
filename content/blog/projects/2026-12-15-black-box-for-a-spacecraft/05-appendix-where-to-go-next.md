---
title: "Appendix. Where to Go Next: Improvements You Can Add"
---

The Analyzer works, and it is far from finished. The second half of this page goes further and lists whole new modules to build. That's on purpose. A tutorial that ends with "and now it is perfect" teaches you nothing about what to do on Monday. This page is a list of things to build next, in roughly the order of how hard they are, each one small enough to be an evening or a weekend.

For each idea you'll find what it is, why anyone would want it, where in the code to begin, and the trap to watch for. None has a solution here. The first rule of the series still holds: **write it, break it, and let the compiler and the tests tell you what you got wrong.** Keep each one as its own commit, with a title and a line of why, the way the series did.

Nothing here needs more than the tools you already have: cFS, `cargo`, `gcc` and `make`.

## Easier: one file, a test or two

### 1. A spreadsheet mode for `bbdump`

`bbdump` prints for a person. Add `--csv`, which prints one line per record with the fields separated by commas, so that a spreadsheet or a plotting script can read a capture: sequence, seconds, app, event id, type, text.

*Where:* `bbdump/src/main.rs`, next to `print_records`. *Trap:* event text can contain commas and quotes. Read how CSV quotes a field (surround it with `"`, and double any `"` inside), and write a test with a text like `Pipe Overflow,MsgId 0x80e`, which you've already seen in a real capture.

### 2. Make every byte of a file lie, one at a time

D9's parser tests damage one thing each, chosen by you. A stronger test damages *everything*, one place at a time. Take a good file from `two_records()`, and for every byte position and every bit, flip the bit and call `parse`. The only acceptable answers are `Ok` (a flip in a place the checksum doesn't cover, if there is one) or an `Err`. A panic is a bug.

*Where:* `bbdump/src/parse.rs`, in `mod tests`. *Trap:* the checksum covers the records but not the header, so some header flips will produce *different* errors, and you'll learn what each field is protected by. That's the point.

### 3. A second look at the units

Event times are whole seconds, so a burst of fifty errors in one second shows `+0s` for all of them (you saw exactly that in D7). Black Box's record has no sub-second field, so this can't be fixed in the Analyzer alone. Decide what to do with it: leave it, or change Black Box's record (a C change, a Rust change, the layout asserts on both sides, the file version, and `bbdump`: a good exercise in how far a one-field change travels).

*Where:* start at `blackbox_lib.h` and follow every place the compiler or a test complains.

### 4. Name the severities in one place

The severity numbers (2 information, 3 error, and so on) are copied by hand into Rust, in `events.rs` and `timeline.rs`. Add a function to `analyzer_core.h`, like `analyzer_layout_ok`, that C calls at start-up with the real `CFE_EVS_EventType_*` values and Rust compares with its constants. A cFE change that renumbers them would then stop the Analyzer at boot, with a message.

*Where:* `ffi.rs` and `analyzer_app.c`, in the same style as `ANALYZER_CheckLayout`. *Trap:* don't add the check to a place that only runs in tests.

## Medium: a new feature

### 5. Silence as a clue

The Big Task at the end of D6: an app that talked a lot and then stopped. Write `find_silence`, return which app, and add a line to the report. Silence is often the interesting part of a fault: the app that crashed doesn't send an error, it sends nothing.

*Where:* `analysis.rs`, then `Findings`, `report.rs` and one test. *Trap:* very short recordings (D6 discusses them), and the Analyzer's own events, which `is_trouble` doesn't cover because silence is about *any* event, not just trouble.

### 6. Thresholds per app

One burst threshold fits every app badly: a noisy file-manager app and a quiet power app shouldn't share a number. Extend the table with a short list of *(app name, burst count)* overrides, say four. Rust's `check` must validate every entry. `find_burst` must use the right number for each app.

*Where:* `ANALYZER_Rules_t` and its Rust twin, the table files, `rules.rs`. *Trap:* the struct grows, so both `assert!`s change, the size comment changes, and the old `.tbl` files are now the wrong size and the table service will refuse them: you have to rebuild the tables too. Notice how many places that is, and then think about versioning a table.

### 7. Telemetry that carries the finding

Today the ground learns about an incident from two events. Add a telemetry packet that carries the `Summary` itself: worst app and count, burst, repeat, trigger sequence. A ground system can plot a number, and it can't plot an event's text.

*Where:* `analyzer_msgs.h` (a new message and ID: pick a topic number nobody uses, searching the other apps for it as D6 did), `sch_lab`/`to_lab_sub` tables as in D8, `ANALYZER_RunAnalysis`. *Trap:* explicit spare bytes and a size assert, as in the housekeeping packet. A struct that crosses a network has all the padding rules of one that crosses the FFI border, and then some.

### 8. Analyze a file, not just the ring

Add a command that takes a file name (`/ram/bb_000102.bin`) and analyzes *that* capture instead of the live ring. You already have a parser: `bbdump/src/parse.rs`. Move the parsing into `analyzer_logic` (it is `no_std`-friendly if you avoid `Vec`; use a fixed-size buffer and the same 128-record limit), read the file with the OSAL calls from D7 on the border side, and share the rest.

*Where:* `parse.rs` (moves), `ffi.rs` (a new border function), `analyzer_cmds.c`. *Trap:* a file name from a command is **input from outside**. Check its length, check that it ends in a zero, and decide what directory you accept (D7's rule: nothing a command says chooses where the Analyzer *writes*, and reading deserves the same care).

### 9. Remember across a restart

`LastIncident` lives in the app's memory, so after a restart the Analyzer will report an old incident again the first time Black Box's counter changes. cFE has a **Critical Data Store** (CDS) that survives an app restart for exactly this kind of number. Store `LastIncident` and the auto-save counter there.

*Where:* `analyzer_app.c`. Read `CFE_ES_RegisterCDS` and `CFE_ES_CopyToCDS` in `cfe_es.h`. *Trap:* a CDS block that already exists has contents from the *previous* version of your struct. Add a version or a magic number, as the Black Box file has.

## Harder: a real engineering step

### 10. A quicker burst finder, with proof

`find_burst` compares every trouble record against every later one. It's fine for 128 records and wasteful at 12,800. A **sliding window** does it in one pass: keep a count per app of the records currently inside the time window, add the new one, drop the ones that fell off the old end. It's easy to get subtly wrong, and that's why the series started with the slow version.

Write it as `find_burst_fast`, and write a test that builds many pseudo-random recordings and checks that both finders give the **same** answer for each. The slow one is now your specification.

*Where:* `analysis.rs`, `tests.rs`. *Trap:* ties (which burst wins when two have the same count) and the eight-app limit: the fast version must break ties the way the old one did, or the tests rightly disagree.

### 11. Check the `unsafe` with a tool

Rust has an interpreter for `unsafe` code called **Miri**, which runs your tests and complains about undefined behaviour that a normal run lets pass: a read of uninitialised memory, a pointer used after its memory is gone, a misaligned access. It's an optional component of the nightly toolchain, installed with `rustup`, and it works on the pure-Rust tests (`analyzer_logic` and `bbdump`). The border tests call fakes through raw pointers, so try those too and read what it says.

*Where:* `rustup toolchain install nightly --component miri`, then `cargo +nightly miri test -p analyzer_logic`. *Trap:* leave the project's pinned stable toolchain alone. Use the `+nightly` for this experiment only, and see which of your `SAFETY` comments, if any, turns out to be wrong.

### 12. Build for a different processor

The Analyzer is built for the computer you sit at. A flight build is for another one. Choose a target you can compile for (`rustup target list`), add `--target` to the `cargo` command in `CMakeLists.txt`, and see what breaks: the C compiler for that target, the library paths, the hand-written `c_char`, and the `u32` and `usize` assumptions in the border. It might not link on your first try. That *is* the exercise: finding out which of the border's assumptions were really about your laptop.

*Where:* `apps/analyzer/CMakeLists.txt`. *Trap:* a 32-bit target makes `usize` 32 bits. Look at every `as usize` and `as u32` in `ffi.rs` and see whether the arithmetic is still right.

### 13. Test the C half, too

Part C's last chapter tested the Black Box with cFS's stubs. The Analyzer's C half (the message dispatch, the table reading, the Black Box watcher) has no unit tests. Write them: one for `ANALYZER_HandleMessage` with an unknown message ID, one for the watcher with a wrong-sized packet, one for `ANALYZER_ReadRules` when the table's address can't be taken. Use the stubs, as C9 did.

*Where:* `apps/analyzer/unit-test/`, modelled on `apps/blackbox/unit-test/`. *Trap:* the Rust library is linked into the app, so the test build has to either stub the `analyzer_*` functions or link a Rust build made for tests. Choose one and say why.

## Beyond the Analyzer: more modules for cFS

The recipe you learned works for any module: an empty app that boots, a pipe and a subscription, commands and housekeeping, a table, a file or two, tests. Here are projects that use it, each a few chapters of the size of this series. Some use Rust, some C, and a few are better as a pair like Black Box and the Analyzer. The ready-made apps are in `apps/` in your checkout, so read the one nearest to your idea first: a real mission's version is the best reference you can get.

### A fault injector (C or Rust, medium)

You tested the Analyzer by sending Black Box commands it doesn't know. A real tester wants more: an app that publishes made-up events and telemetry *on command* and can be told to misbehave. "Send ten errors from fake app X in two seconds", "go silent", "repeat event 7 every second". It makes every rule in D6 testable on demand, without waiting for a real fault, and it is the missing half of C8 and D8's loops. *Start with:* a table of scripted scenarios, and a command that starts one. *Trap:* an app that sends events under *another app's name* is lying to the system. Keep a fixed, obvious name (`FAULTGEN`) so nobody mistakes it for the real thing.

### A simulated spacecraft subsystem (C, medium)

A battery that drains and charges on a schedule, a temperature that follows the sun. It publishes telemetry and, when a value crosses a limit, an event. With it the Black Box has something *physical* to witness, and the Limit Checker app (`lc`) has something to watch. *Start with:* the Scheduler tables in B5, which already run apps once a second. *Trap:* real flight code never trusts a simulation's numbers to be sane, so validate what you publish.

### A safe-mode manager (C, harder)

Part A described safe mode: when things go wrong, shut down what isn't essential and wait for help. Write a small state machine app (*nominal*, *watch*, *safe*) that subscribes to the Analyzer's housekeeping and incident events, and changes state according to a table. Every transition is an event, and a command from the ground can reset it. *Start with:* the states on paper, and the table of "what moves us from where to where". *Trap:* a manager that reacts to events can be triggered by an attacker, or by itself. Rate-limit its decisions, and make leaving safe mode a ground command only.

### A command sequencer (C, harder)

Another app that exists in the real system, `sc`, runs time-tagged command lists. Write a tiny one: a table of *(time, message ID, command code)*, and an app that sends each at its time. It teaches time, tables, and the Software Bus from the sending side. *Trap:* commands sent by an app arrive like commands from the ground, so everything in C5 (check length, check code) applies to *your own* messages too.

### A whole app in Rust (Rust, harder)

The Analyzer is C on the outside and Rust on the inside. Can the outside be Rust too? In principle, `ANALYZER_AppMain` can be a `#[no_mangle] extern "C" fn` written in Rust that calls the cFE functions through `extern` blocks. It's the same border, with the border now covering all of cFE's API instead of a handful of functions. *Start with:* the smallest version, an app that registers, creates a pipe, sends one event and exits cleanly. *Trap:* every cFE call needs a hand-written declaration, and a wrong one fails silently (D2). Ask yourself how much of the API you'd write, and whether the generated-declarations tools that other projects use are worth their extra dependency. We chose not to use one, and that was a decision.

### A library other apps share (Rust, medium)

Black Box's ring lives in a library so that other apps can read it. Is there some other piece of logic that two apps want? The CRC-16 from D9 is one: Black Box has it in C, `bbdump` in Rust. Put a Rust function behind a small cFS *library* (a module with no task) and call it from a C app. *Trap:* a library is loaded once, and two apps call it from different tasks at once. Anything with state needs a lock (C4), and Rust's `static mut` is `unsafe` for exactly that reason.

### Ground tools in Rust (Rust, easy to medium)

Rust is at its easiest on the ground, where `std` and `Vec` are allowed, and `bbdump` is the pattern to copy.

- **A telemetry viewer:** listen on the UDP port that `tlm_recv` listens on (B4), decode the headers (A1 and B4 drew them), and print named fields for the packets you know. *Trap:* the same as in D9: trust nothing, check lengths before indexing.
- **A table file writer:** make `.tbl` files for the Analyzer's rules from a text file, without recompiling C. Read the header format in `cfe_tbl_filedef.h` and look at one of your own `.tbl` files in a hex viewer. The `python3` script in D8 that damaged a table was a five-line start.
- **A replay tool:** read a Black Box capture with `bbdump`'s parser and send its events back into a running cFS as packets (through `ci_lab`, the same port `cmdUtil` uses), to reproduce an incident on your laptop and run the Analyzer on it again.

### Multiple computers (C, harder)

Your checkout contains `sbn`, a network layer that connects the Software Bus of one cFS to another. Run two instances, put Black Box on one and the Analyzer on the other, and see what changes: the Analyzer now reads Black Box through the *network* and not through its library, which means it needs a telemetry packet that carries a record, which is item 7 above, taken seriously. *Trap:* delays, lost packets and different clocks. The assumption "both of us see the same second" was true on one computer and isn't now.

## How to choose

If you only do two, do **2** (the byte-by-byte test), which teaches you the parser better than reading it again, and **10** (the faster finder with the slow one as the specification), which shows what a test is *for*. If you want to see the border from the other side, do **4** or **8**. If you want something to show somebody, do **7**, because a number on a screen explains the project in ten seconds. If you want a new project, the **fault injector** is the best next module: you will use it for everything else.

Whatever you pick, work as the series did: the simplest version that runs, a commit with a line of why, a test that fails first, and the rule of the whole project: *the unsafe parts stay small, written down, and at the edge.*

**Back to:** [the start of Part D](./04-teach-it-to-investigate-in-rust.md) or [the glossary](./01.7-glossary.md).
