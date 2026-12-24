---
title: "1. Two Doors and a Table: How Linux Sees a Gamepad"
---


This project is one program with two doors and a table between them: it walks in through one door, puts what it learns on the table, and walks out through the other. This chapter shows you both doors, then sets up Rust and starts the crate.

## What happens when you plug a pad in

You push a USB cable into the computer. The kernel notices a new USB device, asks it who it is (`045e:028e`, in my case: vendor Microsoft, product "Xbox 360 controller"), and loads the driver that handles that pair of numbers. The driver, called `xpad`, understands the pad's own language and translates it into a **common** one that every program can read. The common language is called **evdev**, and the translation ends up in a file:

```bash
$ ls -l /dev/input/by-id/
lrwxrwxrwx 1 root root 9 usb-045e_XBOX_360_For_Windows_000000000001-event-joystick -> ../event8
lrwxrwxrwx 1 root root 6 usb-045e_XBOX_360_For_Windows_000000000001-joystick -> ../js0
```

`event8` is a file you can open and read. Read it while you press a button and you get a record. Records are fixed in size, and they are what the whole first half of this project is about:

![An evdev record: a 16 byte timestamp, then a 2 byte type, a 2 byte code and a 4 byte value](./images/event-record.svg)

*Every event the kernel gives us is 24 bytes, and only the last 8 matter to us.*

A record says three things. The **type** says what kind of thing happened (1 is a key or button, 3 is an axis that sits at a position, 2 is a movement like a mouse). The **code** says which one (`0x130`, which the kernel's headers name `BTN_SOUTH`, is the bottom button of the diamond). The **value** says what happened to it: 1 for down, 0 for up, or for an axis, how far over it is.

The kernel does not care that my pad says it is an Xbox pad. A keyboard, a mouse and a gamepad all speak this language, which is why a program like ours can read *all three* and treat them as parts of one thing.

## The other door

Games do not read `/dev/input/event8`. Some do, but the usual way for a modern Linux game is SDL, which looks at the controller through the **HID** layer, the standard "human interface device" protocol that USB gamepads speak. A HID device describes itself with a **report descriptor**: a little table of contents that says "my reports are 64 bytes; byte 0 is an id; bytes 3 to 6 are 32 buttons, one bit each; the next two bytes are the left stick's x axis...", and so on. After that, the device just sends reports, and the reader knows what each byte means.

Here is the trick that makes this project possible. Linux has a file, **`/dev/uhid`**, where a *program* can say "pretend there is a HID device with this descriptor", and then keep sending reports to it. The kernel does the rest. It creates a device that games find like any other, with no driver and no soldering iron:

![Several real devices are read by the remapper, merged into one state, and written to /dev/uhid as a single new gamepad](./images/overview.svg)

*The whole program: translate on the way in, one plain picture in the middle, translate on the way out.*

So the program has one job in each direction, and a model in the middle:

- **In:** read the records of every real device, and translate each into "this button went down" or "this axis is here" in a vocabulary of our own.
- **In the middle:** keep one picture of the controller, *as the game should see it*.
- **Out:** every millisecond, turn the picture into a 64 byte report and write it to the virtual device.

If you remember one thing from this page, remember that there is a **translation on each side and a plain data structure in the middle**. Most of the code is the two translations, and the data structure is the reason they can be tested without a controller.

## Why SInput

A report has to follow *some* layout. We could invent one, but then no game would know it. **SInput** is an open one, from Handheld Legend, made for handheld consoles and exactly our problem: it has 32 buttons, two sticks, two triggers, a d-pad, and room for a gyro and an accelerometer. SDL has a driver for it, and this project relies on exactly that. A game that uses SDL can then see paddles, a gyro and everything else we want to pass through, even though the real pad only offered some of it.

That is the reason for the project. Plenty of gaming pads, a GameSir G7 Pro for one, have four paddles and a gyro, but can only show them to Linux as a *keyboard* and a *mouse*. A program that grabs all three devices and shows one SInput pad puts the paddles back on the pad and turns the mouse back into a gyro. (The repository ships a config for exactly that kind of pad, `configs/gamesir.json`, and we use it in the tests.) My Kreo has no paddles and no gyro, so what I build to try things on it is a pad where my own buttons mean what I choose, and where a keyboard can add the paddles. The code is the same.

## How we will know it works

Three kinds of checks run through the project:

1. **Unit tests**, on the parts that make bytes and decide meanings. They run anywhere: `cargo test`.
2. **The real pad**, at the end of each step that touches a device. You press things and read what the program says.
3. **A real reader of the virtual pad.** We open the new device the way a game would, and check that what we press comes out in the right place.

Each step's **Check your work** section says which of the three applies.

## Installing Rust

You need a Rust compiler, `cargo` (its build tool) and a C linker. The version this project asks for is **1.85 or newer** for chapters 1 to 6, and **1.95 or newer** for the window in chapters 7 and 8.

```bash
# Debian, Ubuntu (also under WSL on Windows)
sudo apt install build-essential curl linux-libc-dev
# Fedora
sudo dnf install gcc curl kernel-headers
# Arch
sudo pacman -S base-devel curl linux-api-headers

# then, on any of them, the official installer:
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

On a Mac the first part is `xcode-select --install`, but note that this project talks to Linux kernel files, so a Mac can read the chapters and run the pure parts (config, bytes, tests), and nothing more.

Open a new terminal and check:

```bash
rustc --version
cargo --version
```

```text
rustc 1.100.0-nightly (e7769602a 2026-08-24)
cargo 1.100.0-nightly (e8cb624d5 2026-08-22)
```

(Yours will say a stable version, for example `rustc 1.9x.0`, and a different date. If it says something older than 1.85, run `rustup update`.)

### A first program

Make a throwaway project to see what `cargo` does for you:

```bash
cargo new first
cd first
ls -A
cat src/main.rs
```

```text
Cargo.toml
.git
.gitignore
src
fn main() {
    println!("Hello, world!");
}
```

`cargo new` made a `Cargo.toml` (the project's name, version and dependencies), a `src/main.rs`, a git repository and a `.gitignore`. Now run it:

```bash
cargo run
```

```text
   Compiling first v0.1.0 (/home/you/first)
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.14s
     Running `target/debug/first`
Hello, world!
```

`cargo run` built a **dev** build (quick to compile, slow to run, with debug information) into `target/debug/`. `cargo build --release` makes an optimised one in `target/release/`. We will always use the dev build, since a remapper spends nearly all its time asleep.

The linker note: the first build on a machine with no C compiler fails with `linker 'cc' not found`. Installing the `build-essential`, `gcc` or `base-devel` line above fixes it. Delete the `first` folder when you are done.

## Starting the crate

The first commit is the dullest one, on purpose. We want a program that starts, reads one thing from the command line, complains politely if it is missing, and has logging we can turn up when something goes wrong. Everything else in the project hangs on this skeleton.

Plug your pad in and find it first, because you will want its name soon:

```bash
ls /dev/input/by-id/
```

Write down the name ending in `-event-joystick`. If you see two or three lines for the pad, that is normal, and you want the `event` one.

### Three crates, three jobs

- `log` is the interface programs use to say things (`log::info!`, `log::warn!`).
- `env_logger` decides where those messages go, by reading the `RUST_LOG` environment variable.
- `anyhow` gives `main` an easy error type: any error converts into one with `?`, and printing it shows the whole chain of causes. A program like this has no use for a hand written error enum, so we do not write one.

Add them with `cargo add anyhow log env_logger`.

### How Rust says "that went wrong"

Almost every line of this project can fail. A file is missing, a pad is unplugged, a config has a typo. Rust has no exceptions. A function that can fail says so in its return type, `Result<T, E>`: either `Ok(value)` or `Err(error)`. The caller cannot use the value without first deciding what to do about the error. The compiler will not let it forget.

Mostly the decision is "I can't fix this here, hand it to my caller", and the `?` operator does exactly that. `let text = read_to_string(path)?;` means: if this is `Ok`, give me the text; if it is `Err`, return the error from *this* function, now.

That leaves one problem. An error handed up through five functions arrives at `main` saying `No such file or directory`, and nothing more. Which file? Why was it being read? `anyhow` fixes that with `.with_context(...)`, which wraps the error in a sentence from the level that knows what it was trying to do. Here is the whole idea in one program. Make a throwaway crate, `cargo add anyhow`, and put this in `src/main.rs`:

```rust src/main.rs
use anyhow::{Context, Result};

fn read_settings(path: &str) -> Result<String> {
    // `?` hands the error back to our caller; `with_context` adds a sentence on top.
    let text = std::fs::read_to_string(path).with_context(|| format!("cannot read the settings from {path}"))?;
    Ok(text)
}

fn main() -> Result<()> {
    let text = read_settings("/no/such/file.json")?;
    println!("{} bytes", text.len());
    Ok(())
}
```

```text
Error: cannot read the settings from /no/such/file.json

Caused by:
    No such file or directory (os error 2)
```

Read it from the top down: what we were doing, then why it failed. When `main` returns an `Err`, Rust prints it this way and the program exits with status 1. We wrote no printing code at all. Every error message in this project is built like this. The bottom line comes from the operating system, and each line above it comes from a level of our code that added what it knew.

Two smaller things the assignment leans on:

- `std::env::args()` is an iterator over the command line, and its first item is the program's own name, not the first argument.
- `let Some(path) = args.next() else { ... };` is a `let` that might not match. If it doesn't, the `else` block runs, and it must leave the function (`return`, `bail!`, `exit`). After that line, `path` is simply there, with no extra indentation.

### Assignment 1: A Crate That Takes A Config Path

Here is the assignment:

- Create the project: `cargo new gamepad-remapper`, then `git init` if `cargo` did not, and commit the empty project as `00 empty project`.
- Add the three crates above.
- Make `main` return `anyhow::Result<()>`.
- Initialise `env_logger` so that the filter is `info` unless `RUST_LOG` says otherwise.
- Take the first command line argument as the settings path. If there is none, stop with the message `usage: gamepad-remapper <config.json>`.
- If there is one, log `would read the settings from <path>` at `info` level.
- Add `/target` to `.gitignore`, and commit `Cargo.lock` (a program, unlike a library, commits its lock file, so everybody builds with the same crate versions).
- Hint: `std::env::args().skip(1)` skips the program's own name, and `let Some(x) = it.next() else { ... };` is the tidy way to say "this must exist, or leave".
- Hint: `env_logger::Env::default().default_filter_or("info")`.

### Check your work

```bash
cargo run
cargo run -- x.json
```

```text
Error: usage: gamepad-remapper <config.json>
[2026-12-21T00:56:19Z INFO  gamepad_remapper] would read the settings from x.json
```

The first line is the point of using `anyhow`: `bail!` built the error, and Rust printed it when `main` returned it, with an exit code that is not zero (try `echo $?` straight after). The timestamp will be yours.

Commit it as `01 A Crate That Takes A Config Path`. A commit message in this project is a number, a plain title, and a few lines that say *why*.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/c3afb1658d51484ca377fec05897f1cb554383f6">Code review: 01 A Crate That Takes A Config Path</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/c3afb1658d51484ca377fec05897f1cb554383f6.patch">Patch for step 1</a>
</div>

### Code review

The whole program:

```rust src/main.rs
use anyhow::{Result, bail};

fn main() -> Result<()> {
    // Log at info level unless RUST_LOG says otherwise; RUST_LOG=debug shows the
    // chatty messages.
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let mut args = std::env::args().skip(1);
    // The config path is the one thing the program cannot guess. Without it, stop
    // with a usage line instead of a panic.
    let Some(config_path) = args.next() else {
        bail!("usage: gamepad-remapper <config.json>");
    };

    log::info!("would read the settings from {config_path}");
    Ok(())
}
```

The one line to remember is the first in `main`: setting `RUST_LOG=debug` is the first thing to reach for when the pad does something strange later on.

### Task: what does `RUST_LOG` do?

Run the second command again with `RUST_LOG=off` in front, then with `RUST_LOG=warn`. What changes, and why?

<details>
<summary>Solution</summary>

Both hide the line. Our message is at level `info`, and `warn` and `off` are stricter, so `env_logger` drops it. `RUST_LOG=debug` shows it and everything below it.

</details>

## The chapter in brief

- Two doors: the kernel's **evdev** files (in) and **`/dev/uhid`** (out), with one plain picture of the controller between them.
- Games read **HID reports**, and **SInput** is an open layout that SDL already understands.
- A program starts as a shell that parses its arguments and logs, nothing else.
- `anyhow` for the error type in a program; `log` and `env_logger` for messages you can turn up.
- Commit `Cargo.lock` for programs.

**Next:** [Chapter 2](./02-words-and-settings.md) gives the program its vocabulary, and the first tests.
