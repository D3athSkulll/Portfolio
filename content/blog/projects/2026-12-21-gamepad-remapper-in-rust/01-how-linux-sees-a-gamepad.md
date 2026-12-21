---
title: "1. How Linux Sees a Gamepad"
---


Before writing code, let me show you the two doors this program will use, because everything else in the project is about walking through one door, putting something on a table, and walking out of the other.

## What happens when you plug a pad in

You push a USB cable into the computer. The kernel notices a new USB device, asks it who it is (`045e:028e`, in my case: vendor Microsoft, product "Xbox 360 controller"), and loads the driver that handles that pair of numbers. The driver, called `xpad`, understands the pad's own language and translates it into a **common** one that every program can read. The common language is called **evdev**, and the translation ends up in a file:

```bash
$ ls -l /dev/input/by-id/
lrwxrwxrwx 1 root root 9 usb-045e_XBOX_360_For_Windows_000000000001-event-joystick -> ../event8
lrwxrwxrwx 1 root root 6 usb-045e_XBOX_360_For_Windows_000000000001-joystick -> ../js0
```

`event8` is a file you can open and read. Read it while you press a button and you get a record. Records are fixed in size, and they are what the whole first half of this project is about:

![An evdev record: a 16 byte timestamp, then a 2 byte type, a 2 byte code and a 4 byte value](./images/event-record.svg)

A record says three things. The **type** says what kind of thing happened (1 is a key or button, 3 is an axis that sits at a position, 2 is a movement like a mouse). The **code** says which one (`0x130`, which the kernel's headers name `BTN_SOUTH`, is the bottom button of the diamond). The **value** says what happened to it: 1 for down, 0 for up, or for an axis, how far over it is.

Notice something nice: the kernel does not care that my pad says it is an Xbox pad. A keyboard, a mouse and a gamepad all speak this language, which is why a program like ours can read *all three* and treat them as parts of one thing.

## The other door

Games do not read `/dev/input/event8`. Well, some do, but the common way for a modern game on Linux is to use SDL, which looks at the controller through the **HID** layer, the standard "human interface device" protocol that USB gamepads speak. A HID device describes itself with a **report descriptor**: a little table of contents that says "my reports are 64 bytes; byte 0 is an id; bytes 3 to 6 are 32 buttons, one bit each; the next two bytes are the left stick's x axis...", and so on. After that, the device just sends reports, and the reader knows what each byte means.

Here is the trick that makes this project possible. Linux has a file, **`/dev/uhid`**, where a *program* can say "pretend there is a HID device with this descriptor", and then keep sending reports to it. The kernel does the rest. It creates a device that games find like any other, with no driver and no soldering iron:

![Several real devices are read by the remapper, merged into one state, and written to /dev/uhid as a single new gamepad](./images/overview.svg)

So the program has one job in each direction, and a model in the middle:

- **In:** read the records of every real device, and translate each into "this button went down" or "this axis is here" in a vocabulary of our own.
- **In the middle:** keep one picture of the controller, *as the game should see it*.
- **Out:** every millisecond, turn the picture into a 64 byte report and write it to the virtual device.

If you remember one thing from this page, remember that there is a **translation on each side and a plain data structure in the middle**. Most of the code is the two translations, and the data structure is the reason they can be tested without a controller.

## Why SInput

A report has to follow *some* layout. We could invent one, but then no game would know it. **SInput** is an open one, from Handheld Legend, made for handheld consoles and exactly our problem: it has 32 buttons, two sticks, two triggers, a d-pad, and room for a gyro and an accelerometer. SDL has a driver for it, and this project relies on exactly that. A game that uses SDL can then see paddles, a gyro and everything else we want to pass through, even though the real pad only offered some of it.

That is the reason for the project. Plenty of gaming pads, a GameSir G7 Pro for one, have four paddles and a gyro, but can only show them to Linux as a *keyboard* and a *mouse*. A program that grabs all three devices and shows one SInput pad puts the paddles back on the pad and turns the mouse back into a gyro. (The repository ships a config for exactly that kind of pad, `configs/gamesir.json`, and we use it in the tests.) My Kreo has no paddles and no gyro, so what I build to try things on it is a pad where my own buttons mean what I choose, and where a keyboard can add the paddles. The code is the same.

## How we will know it works

There are three ways to know, and the project uses all of them:

1. **Unit tests**, on the parts that make bytes and decide meanings. They run anywhere. `cargo test`.
2. **The real pad**, at the end of each step that touches a device. You press things and read what the program says.
3. **A real reader of the virtual pad.** We open the new device as a game would and check that what we press comes out, in the right place.

Each chapter says which of these is available. When a step is only worth the first, it says so too.

## Setting up

Make a project folder and a git repository now. You will make a commit at the end of each chapter, and a history of small commits is the best notes you can have.

```bash
cargo new gamepad-remapper
cd gamepad-remapper
git add -A && git commit -m "00 empty project"
```

Plug your pad in and find it:

```bash
ls /dev/input/by-id/
```

You are looking for a name ending in `-event-joystick`. Write it down. If you see two or three lines for the pad, that is normal, and you want the `event` one.

---

## Starting the crate

The first commit is the dullest one, and it is on purpose. We want a program that starts, reads one thing from the command line, complains politely if it is missing, and has logging we can turn up when something goes wrong. Everything else in the project hangs on this skeleton.

### Step 1: a program that does nothing, correctly

> **Commit 01: A Crate That Takes A Config Path.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/be0deeef2443df5361b9e806ad8bc1c87a37339d).

**Assignment.** Write a `main` that takes the path of a settings file as its first argument. If there is none, it stops with a message that says how to use the program. If there is one, it logs "would read the settings from <path>". Use the `log` and `env_logger` crates so that `RUST_LOG=debug` can make it chattier.

You already have the project from the first half of this chapter. Add the three crates:

```bash
cargo add anyhow log env_logger
```

Three crates, three jobs. `log` is the interface programs use to say things (`log::info!`, `log::warn!`). `env_logger` is the thing that decides where those things go, by reading the `RUST_LOG` environment variable. `anyhow` gives `main` an easy error type: any error can be turned into one with `?`, and printing it shows the whole chain of causes. A program like this has no use for a hand written error enum, so we do not write one.

**Hints.**

- `fn main() -> anyhow::Result<()>` lets you use `?` and `bail!` inside `main`.
- `std::env::args().skip(1)` skips the program's own name.
- `let Some(x) = it.next() else { ... };` is the tidy way to say "this must exist, or leave".
- `env_logger::Env::default().default_filter_or("info")` means "info unless `RUST_LOG` says otherwise".

Try it before you read on. Mine looked like this:

<details>
<summary>Solution</summary>

```rust src/main.rs
use anyhow::{Result, bail};

fn main() -> Result<()> {
    // RUST_LOG=debug turns on the chatty messages, "info" is the default.
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let mut args = std::env::args().skip(1);
    let Some(config_path) = args.next() else {
        bail!("usage: gamepad-remapper <config.json>");
    };

    log::info!("would read the settings from {config_path}");
    Ok(())
}
```

</details>

Also add a `.gitignore` with `/target` in it, and commit `Cargo.lock`. A program (as opposed to a library) should commit its lock file, so that everybody who builds it gets the same versions of the crates.

#### Try it

```text
$ cargo run
Error: usage: gamepad-remapper <config.json>

$ cargo run -- x.json
[2026-12-21T00:56:19Z INFO  gamepad_remapper] would read the settings from x.json
```

The first line is the point of using `anyhow`: the error was built by `bail!` and printed by Rust when `main` returned it, with an exit code that is not zero. Try `echo $?` after it.

#### Task: what does `RUST_LOG` do?

Run the second command again with `RUST_LOG=off` in front, then with `RUST_LOG=warn`. What changes, and why?

<details>
<summary>Solution</summary>

Both hide the line. Our message is at level `info`, and `warn` and `off` are stricter, so `env_logger` drops it. `RUST_LOG=debug` shows it and anything below it. Remember this switch: when the pad does something strange later on, `RUST_LOG=debug` is the first thing to reach for.

</details>

Commit as `01 A Crate That Takes A Config Path`, and say in the message what you will try. The messages in my repository follow a pattern you may like: a number, a plain title, then a few lines that say *why*, then a **Try it** line.


### The chapter in brief

- A program starts as a shell that parses its arguments and logs, nothing else.
- `anyhow` for the error type in a program, `log` + `env_logger` for messages you can turn up.
- Commit `Cargo.lock` for programs.

**Next:** [Chapter 2](./02-words-and-settings.md) gives the program its vocabulary, and the first tests.
