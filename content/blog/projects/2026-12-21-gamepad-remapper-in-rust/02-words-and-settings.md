---
title: "2. Words, a Memory and a Settings File"
---

The program now has a name, a way to be started and nothing to say. This chapter gives it a vocabulary: what a controller *is*, where its current state lives, and how a person tells the program which real device to read. There is no device, no `unsafe` and no kernel in any of it, so for the first time we can write tests.

## Why compass names

An Xbox pad has A, B, X, Y. A PlayStation pad has cross, circle, square, triangle, in the same four places. A Nintendo pad has B, A, Y, X in the same four places *but with the letters moved*. If you call a button "A", you have to decide whose A. So the vocabulary here uses *where the button is*: **south** is the one at the bottom. That is also the name the Linux kernel uses (`BTN_SOUTH`), which turns out to matter a great deal in [chapter 7](./07-a-window-to-watch-it.md).

## The scale problem

Devices disagree about numbers. A trigger is 0 to 255 on one pad and 0 to 1023 on the next. A stick runs from -32768 to 32767 on one pad and from 0 to 255 on another, with the middle at 128. If everything in the program used the device's own numbers, every place that touched an axis would need to know which device it was. So we pick **one scale for each kind of axis** and convert once, on the way in. For the sticks it is -32767 to 32767, for the triggers 0 to 32767, for the d-pad -1 to 1.

That makes the stretching function the heart of this chapter. Its formula is `(value - src.min) * dst_span / src_span + dst.min`. Two things follow from it:

- The sums must be done in `i64`. `i32::MAX * 32767` does not fit in an `i32`, and in a debug build Rust would stop the program there.
- A source range that runs *backwards* (`1023` down to `-1023`) makes `src_span` negative, and the answer comes out flipped. That costs nothing, and it is how a config will invert an axis later.

## A memory for the controller

Two decisions before you write the memory:

- **Buttons** are on or off. Sixteen of them fit in a single `u32`, one bit each. `1 << (button as u32)` is the bit for a button, because a fieldless enum casts to its position.
- **Axes** are numbers, so an array of `i32`, indexed the same way.

A device will tell the state about things that happened, so the state needs one way in, an enum named `Action`: either an axis has a value, or a button went down or up. And there is one rule to get right, which the second group of tests below pins down. A stick says "I am *here*", so the newest value wins. A gyroscope says "I turned *this much since last time*", so two reports between two ticks must be **added**, or a quick flick that arrives as two events turns half as far as it should. Once the movement has been reported to the game it must be forgotten (`clear_motion`), or the camera would keep spinning at the same speed for ever.

### Assignment 2: Words And A Memory For The Controller

Here is the assignment:

- Create `src/state.rs` and declare it in `main.rs` with `mod state;`.
- Add an enum `Button` with sixteen members: `North`, `South`, `East`, `West` for the diamond, then `LeftBumper`, `RightBumper`, `LeftStick`, `RightStick`, `Select`, `Start`, `Share`, `Mode`, and four paddles `L4`, `R4`, `L5`, `R5`. Give it a constant `Button::ALL` that lists them.
- Add an enum `Axis`: `LeftThumbX`, `LeftThumbY`, `RightThumbX`, `RightThumbY`, `Lt`, `Rt`, `DpadX`, `DpadY`, `YawDiff`, `PitchDiff`, `AccelY`. Give it `Axis::ALL` and a method `canonical_range()` that returns -32767 to 32767 for the sticks, the gyro and the accelerometer, 0 to 32767 for the triggers and -1 to 1 for the d-pad.
- Add `struct AxisRange { min, max }` and `AxisRange::remap(value, src, dst) -> i32`.
- Add `enum Dir { Down, Up }` and `enum Action { Analog { axis, value }, Digital { button, dir } }`.
- Add `struct ControllerState` with `new()`, `push_action()`, `set_button()`, `is_pressed()`, `axis()` and `clear_motion()`.
- In `ControllerState::new()` start the accelerometer's y axis at one eighth of the way down the scale (`-(i16::MAX / 8)`): a pad lying on a table feels one G pulling down on a sensor that reads up to eight.
- Write the tests below first, and make them pass.
- Hint: do not use a wildcard `_ =>` arm when you `match` on `Button` or `Axis`. The compiler then tells you every place that needs a new member.

These are the tests for the stretching function. Each one is short on purpose:

```rust src/state.rs
    /// Same scale in and out: the value must come back untouched.
    #[test]
    fn same_range_changes_nothing() {
        assert_eq!(AxisRange::remap(123, BYTE, BYTE), 123);
    }

    /// The bottom and top of one scale must land exactly on the bottom and top of
    /// the other.
    #[test]
    fn ends_land_on_ends() {
        assert_eq!(AxisRange::remap(0, BYTE, TRIGGER), 0);
        assert_eq!(AxisRange::remap(255, BYTE, TRIGGER), 32767);
    }

    /// A centred stick has to stay centred. Off by one is allowed because the two
    /// scales have an even and an odd number of steps.
    #[test]
    fn middle_lands_in_the_middle() {
        let stick = AxisRange::new(-32768, 32767);
        let centred = AxisRange::remap(0, stick, Axis::LeftThumbX.canonical_range());
        assert!(centred.abs() <= 1, "centre drifted to {centred}");
    }

    /// A range written backwards in the config turns the axis around.
    #[test]
    fn a_backwards_source_flips_the_axis() {
        let mouse = AxisRange::new(1023, -1023);
        let canon = Axis::YawDiff.canonical_range();
        assert_eq!(AxisRange::remap(1023, mouse, canon), -32767);
        assert_eq!(AxisRange::remap(-1023, mouse, canon), 32767);
    }

    /// The widest possible scale must not overflow. In a debug build an overflow
    /// would stop the program, so reaching the end of this test is the check.
    #[test]
    fn big_values_do_not_overflow() {
        let wide = AxisRange::new(i32::MIN, i32::MAX);
        let _ = AxisRange::remap(i32::MAX, wide, TRIGGER);
    }
```

The third is not clever, it is free: it is the backwards range from above, written as a test. The last is the reason for `i64`.

And these are for the memory:

```rust src/state.rs
    /// Pressing two buttons and releasing one must leave the other pressed.
    #[test]
    fn buttons_go_down_and_up() {
        let mut state = ControllerState::new();
        state.set_button(Button::South, Dir::Down);
        state.set_button(Button::R5, Dir::Down);
        assert!(state.is_pressed(Button::South) && state.is_pressed(Button::R5));
        assert!(!state.is_pressed(Button::North));

        state.set_button(Button::South, Dir::Up);
        assert!(!state.is_pressed(Button::South));
        assert!(state.is_pressed(Button::R5));
    }

    /// Stick values replace each other, gyro values add up, and clear_motion empties
    /// the gyro.
    #[test]
    fn positions_replace_but_motion_adds_up() {
        let mut state = ControllerState::new();
        state.push_action(Action::Analog { axis: Axis::LeftThumbX, value: 10 });
        state.push_action(Action::Analog { axis: Axis::LeftThumbX, value: 20 });
        assert_eq!(state.axis(Axis::LeftThumbX), 20);

        state.push_action(Action::Analog { axis: Axis::YawDiff, value: 10 });
        state.push_action(Action::Analog { axis: Axis::YawDiff, value: 20 });
        assert_eq!(state.axis(Axis::YawDiff), 30);

        state.clear_motion();
        assert_eq!(state.axis(Axis::YawDiff), 0);
    }

    /// A fresh controller already feels gravity.
    #[test]
    fn gravity_starts_pointing_down() {
        assert!(ControllerState::new().axis(Axis::AccelY) < 0);
    }
```

### Check your work

```bash
cargo test
```

```text
running 8 tests
test state::tests::big_values_do_not_overflow ... ok
test state::tests::buttons_go_down_and_up ... ok
test state::tests::a_backwards_source_flips_the_axis ... ok
test state::tests::gravity_starts_pointing_down ... ok
test state::tests::ends_land_on_ends ... ok
test state::tests::middle_lands_in_the_middle ... ok
test state::tests::positions_replace_but_motion_adds_up ... ok
test state::tests::same_range_changes_nothing ... ok

test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

The order of the lines is not fixed: tests run in parallel. Commit it as `02 Words And A Memory For The Controller`. (The screenshot in [chapter 9](./09-looking-back.md) shows the full list at the end of the project, 61 tests.)

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/4fc204a43eb88a76751cd6490d4a38db28e62628">Code review: 02 Words And A Memory For The Controller</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/4fc204a43eb88a76751cd6490d4a38db28e62628.patch">Patch for step 2</a>
</div>

### Code review

The stretching function. Integer division in Rust truncates toward zero, which is what we want, and the final `as i32` cannot lose anything, because the answer lies within `dst` for any `value` within `src`:

```rust src/state.rs
impl AxisRange {
    pub const fn new(min: i32, max: i32) -> Self {
        AxisRange { min, max }
    }

    /// Stretch `value` from the scale `src` onto the scale `dst`, keeping how far
    /// along the scale it is. If src runs backwards, the result comes out flipped.
    pub fn remap(value: i32, src: AxisRange, dst: AxisRange) -> i32 {
        // Same scale on both sides: nothing to stretch, and skipping the arithmetic
        // keeps the value exact.
        if src == dst {
            return value;
        }
        // Work in i64: a value times a span can be far bigger than an i32 can hold.
        // Spans, not ends, because the two scales have different widths.
        let src_span = i64::from(src.max) - i64::from(src.min);
        let dst_span = i64::from(dst.max) - i64::from(dst.min);
        let shifted = i64::from(value) - i64::from(src.min);
        (shifted * dst_span / src_span + i64::from(dst.min)) as i32
    }
}
```

Each axis knows its own scale. The compiler checks that the `match` covers every axis, so if you add a twelfth one and forget its range, the build fails. That is the real reason to use an enum here instead of strings:

```rust src/state.rs
    /// The one scale each axis uses inside the program. Every device's numbers are
    /// stretched onto it on the way in, and from it onto the output's scale on the way out,
    /// so no two devices ever have to agree with each other. Sticks and gyro are centred on
    /// 0, triggers start at 0, the d-pad is just -1, 0 or 1.
    pub fn canonical_range(self) -> AxisRange {
        match self {
            Axis::LeftThumbX
            | Axis::LeftThumbY
            | Axis::RightThumbX
            | Axis::RightThumbY
            | Axis::YawDiff
            | Axis::PitchDiff
            | Axis::AccelY => AxisRange::new(-32767, 32767),
            Axis::Lt | Axis::Rt => AxisRange::new(0, 32767),
            Axis::DpadX | Axis::DpadY => AxisRange::new(-1, 1),
        }
    }
```

The memory, and the one rule that matters: the gyro adds up, everything else replaces.

```rust src/state.rs
impl ControllerState {
    /// A controller at rest: no buttons down, sticks centred, and gravity pointing
    /// down.
    pub fn new() -> Self {
        let mut axes = [0; Axis::ALL.len()];
        // 1G on the accelerometer's scale is about an eighth of the full range, and
        // pointing down is negative.
        axes[Axis::AccelY as usize] = -(i32::from(i16::MAX) / 8);
        ControllerState { buttons: 0, axes }
    }

    /// Apply one Action to the state.
    pub fn push_action(&mut self, action: Action) {
        match action {
            Action::Digital { button, dir } => self.set_button(button, dir),
            Action::Analog { axis, value } => match axis {
                // A stick says "I am here", so the newest value wins. A gyro says "I
                // turned this much since last time", so two readings between reports must
                // be added, or quick flicks lose half their movement.
                Axis::YawDiff | Axis::PitchDiff => self.axes[axis as usize] += value,
                _ => self.axes[axis as usize] = value,
            },
        }
    }

    /// Press or release one button by setting or clearing only its own bit, so one
    /// button can never disturb another.
    pub fn set_button(&mut self, button: Button, dir: Dir) {
        let bit = 1 << (button as u32);
        match dir {
            Dir::Down => self.buttons |= bit,
            Dir::Up => self.buttons &= !bit,
        }
    }

    /// True while the button's bit is set.
    pub fn is_pressed(&self, button: Button) -> bool {
        self.buttons & (1 << (button as u32)) != 0
    }

    /// The current value of one axis, on its canonical scale.
    pub fn axis(&self, axis: Axis) -> i32 {
        self.axes[axis as usize]
    }

    /// Only for tests: put an axis exactly where a test wants it, without going
    /// through a device.
    pub fn set_axis(&mut self, axis: Axis, value: i32) {
        self.axes[axis as usize] = value;
    }

    /// Gyro movement is "since the last report", so once a report has been sent the
    /// counters start again from zero.
    pub fn clear_motion(&mut self) {
        self.axes[Axis::YawDiff as usize] = 0;
        self.axes[Axis::PitchDiff as usize] = 0;
    }
}
```

### Task: a seventeenth button

Add a button `Touchpad` to `Button` and run `cargo build`. Predict first: how many places does the compiler make you visit, now, and in the finished program of chapter 8?

<details>
<summary>Solution</summary>

**Now: none.** The build succeeds, because nothing matches on `Button` yet, and `Button::ALL` has a fixed length of 16, so the new member is silently missing from it. That is the trap of a hand-written list. In the finished program the same change stops the build in two places, both `match` expressions with no wildcard arm: `button_bit` in `src/sinput.rs` (which bit of the report the button owns) and `label` in `src/state.rs` (its name in the window). Keeping `match` free of `_ =>` arms on an enum you own is what turns "I forgot" into a compiler error. `ALL` is the one place the compiler cannot protect, so it deserves a test that its length equals the number of variants.

</details>

### Halfway: in brief

- Convert every axis to **one scale on the way in**, so the rest of the program never has to know whose pad it is.
- Do the sums in `i64`; a backwards range flips an axis for free.
- Positions replace, motion adds up, and motion is forgotten once reported.
- Compass names say *where* a button is, not whose logo is on it.

---

## Reading the settings

The memory is ready. Now the program needs to be told which devices to read, and what each of their buttons and axes should become. That is a settings file, and it hides three small problems: the kernel's names, files that people type by hand, and working out what the finished controller can do.

### What the file looks like

At this step the repository carries one full example, `configs/gamesir.json`: a pad with paddles and a gyro, which reaches Linux as three devices (a pad, a keyboard and a mouse). Here is the shape of a config, in the form it has for the pad on my desk (shortened; that file arrives in chapter 4, once we have a real pad to look at):

```json configs/xbox-style.json
{
    "physical_type": "xbox_360",
    "face_style": "xbox",
    "gyro_max": 2000,
    "serial": "0badc0de0001",
    "inputs": [
        {
            "source": "/dev/input/by-id/usb-045e_XBOX_360_For_Windows_000000000001-event-joystick",
            "keys": [
                ["BTN_SOUTH", "south"],
                ["BTN_TL", "left_bumper"]
            ],
            "axes": [
                ["ABS_X", "lthumb_x"],
                ["ABS_Z", "lt"],
                ["ABS_HAT0X", "dpad_x"]
            ]
        }
    ]
}
```

The top says what the **virtual** pad claims to be. `inputs` lists the **real** devices to read: where to find each one, and for every key and axis, what it means. `["BTN_SOUTH", "south"]` reads: when this device sends key `BTN_SOUTH`, press our `south` button.

Three jobs follow:

1. Turn `"BTN_SOUTH"` into the number the kernel sends.
2. Turn the JSON into Rust values, with an error that names a typo.
3. Work out what the virtual pad can do, from what the config feeds it.

### The kernel's names

The kernel reports `0x130`. People want to type `BTN_SOUTH`. The only complete list of which is which is a C header on your disk, `/usr/include/linux/input-event-codes.h`, with about seven hundred lines like these:

```c /usr/include/linux/input-event-codes.h
#define BTN_GAMEPAD   0x130
#define BTN_SOUTH     0x130
#define BTN_A         BTN_SOUTH
#define KEY_1         2
```

Typing that table by hand would be wrong in places and would miss the key somebody wants next month. Rust has a tool for this exact job, a **build script**: a file called `build.rs` next to `Cargo.toml` is compiled and run *before* your crate, and whatever it writes into the output folder you can `include!`. So the script reads the header and writes a Rust file full of `match` arms.

Some things to settle first:

- **Three functions, not one**, because `ABS_X` and `REL_X` are both 0. A pad's left stick and a mouse's sideways movement have the same code and mean different things, and the function you call says which one you mean.
- A line is `#define NAME VALUE`. A value is a decimal number, a hex number, or *another name* (`BTN_A`). Resolve names in a loop until nothing new resolves, so that the order of lines in the header does not matter.
- `cargo:rerun-if-changed=...` lines tell cargo when the script must run again.
- If the header is missing, the build must stop with a message that says what to install, not with "No such file".

The tests, which you can write before the script exists:

```rust src/codes.rs
    /// Both the specific name and the old nickname of a button give the same code,
    /// and plain keyboard keys work too.
    #[test]
    fn finds_buttons_and_their_nicknames() {
        assert_eq!(parse_key("BTN_SOUTH"), Some(0x130));
        assert_eq!(parse_key("BTN_A"), Some(0x130));
        assert_eq!(parse_key("KEY_1"), Some(2));
    }

    /// ABS, REL and key codes overlap as numbers, so asking the wrong group for a
    /// name must fail instead of returning a number of the wrong kind.
    #[test]
    fn keeps_axis_kinds_apart() {
        assert_eq!(parse_abs_axis("ABS_HAT0X"), Some(0x10));
        assert_eq!(parse_rel_axis("REL_X"), Some(0));
        assert_eq!(parse_abs_axis("REL_X"), None);
        assert_eq!(parse_key("ABS_X"), None);
    }

    /// A typo and a table size (ABS_MAX) are both rejected instead of matching
    /// something close.
    #[test]
    fn unknown_names_are_not_guessed() {
        assert_eq!(parse_key("BTN_NOT_A_THING"), None);
        assert_eq!(parse_abs_axis("ABS_MAX"), None);
    }
```

### From JSON to Rust values: serde

The second job, turning text into Rust values, is what **serde** is for. It is two crates that work as a pair. `serde` knows how to build *your* types, and `serde_json` knows how to read *JSON*. Put `#[derive(Deserialize)]` on a struct, and serde writes the code that fills each field from the key of the same name. You never see that code, and you never write a parser.

What makes serde worth it here is the errors. A config is typed by hand, and the person who typed it needs to be told *where* it went wrong. Here is a small settings type, with a rule pair written the way our config writes them, `["BTN_SOUTH", "south"]`. Make a throwaway crate, add `serde` (with `--features derive`) and `serde_json`, and run this:

```rust src/main.rs
#![allow(dead_code)] // the fields are only printed with {:?}
use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Settings {
    name: String,
    deadzone: u16,
    keys: Vec<Key>,
}

/// One rule, written in the file as a pair: ["BTN_SOUTH", "south"].
/// serde reads the pair first, then `try_from` turns the name into a number.
#[derive(Debug, Deserialize)]
#[serde(try_from = "(String, String)")]
struct Key {
    code: u16,
    button: String,
}

impl TryFrom<(String, String)> for Key {
    type Error = String;
    fn try_from((name, button): (String, String)) -> Result<Key, String> {
        // The real project asks a table generated from the kernel header.
        let code = match name.as_str() {
            "BTN_SOUTH" => 0x130,
            "BTN_EAST" => 0x131,
            _ => return Err(format!("unknown key name {name:?}")),
        };
        Ok(Key { code, button })
    }
}

fn main() {
    let good = r#"{ "name": "pad", "deadzone": 800, "keys": [["BTN_SOUTH", "south"]] }"#;
    println!("{:?}\n", serde_json::from_str::<Settings>(good).unwrap());

    for bad in [
        r#"{ "name": "pad", "deadzone": -1, "keys": [] }"#,
        r#"{ "name": "pad", "deadzon": 800, "keys": [] }"#,
        "{\n  \"name\": \"pad\",\n  \"deadzone\": 800,\n  \"keys\": [[\"BTN_SOTH\", \"south\"]]\n}",
    ] {
        println!("{}", serde_json::from_str::<Settings>(bad).unwrap_err());
    }
}
```

```text
Settings { name: "pad", deadzone: 800, keys: [Key { code: 304, button: "south" }] }

invalid value: integer `-1`, expected u16 at line 1 column 31
unknown field `deadzon`, expected one of `name`, `deadzone`, `keys` at line 1 column 26
unknown key name "BTN_SOTH" at line 4 column 33
```

Three mistakes, three different checks, and every message ends with a place:

- **`-1` for a `u16`.** The *type* of the field is the check. We wrote no range test, but `u16` cannot be negative, so serde refuses the value.
- **`deadzon`.** Without `deny_unknown_fields`, serde would quietly skip a key it does not know. The setting would be ignored, and you would spend an evening wondering why your deadzone does nothing. With it, a typo in a key is an error.
- **`BTN_SOTH`.** This is our own check, and it got a line and column for free. `#[serde(try_from = "(String, String)")]` on the type says: read a pair of strings, which serde knows how to do, then call *our* `TryFrom` to turn it into a `Key`. If ours returns `Err`, serde puts our message in its error, along with where it was reading.

The last one is the pattern the assignment uses for `KeyEntry`, `AxisEntry` and `Serial`. Keep the file's *shape* simple for people (a pair of names, a hex string) and the Rust *type* convenient for code (a number). Put the conversion in one `TryFrom`, which you can test on its own.

### Assignment 3: Reading The Settings File

Here is the assignment:

- Add the crates `serde` (with the `derive` feature) and `serde_json`.
- Write `build.rs` so that it generates `parse_key`, `parse_abs_axis` and `parse_rel_axis`, each `fn(&str) -> Option<u16>`, from the header. If the header is missing, `panic!` with a message that names the package to install (`linux-api-headers` on Arch, `linux-libc-dev` on Debian and Ubuntu), and allow the path to be overridden with the environment variable `INPUT_EVENT_CODES_H`.
- Create `src/codes.rs` that `include!`s the generated file, and the tests above.
- Create `src/config.rs` with `Config` (`physical_type`, `face_style`, `gyro_max`, `serial`, `inputs`), `InputConfig` (`source`, `keys`, `axes`), `KeyEntry`, `AxisEntry` and `Serial`, and `Config::load(path)` and `Config::parse(text)`.
- A typo must be reported **by name and place**: `unknown key name "BTN_SOTH" at line 11 column 16`.
- An empty `inputs` list is refused with `the config lists no inputs, so there is nothing to merge`.
- Add `Config::derive_features()` that works out what the virtual pad can do: a stick exists if either of its axes is mapped, the gyroscope and the accelerometer come as a pair, and a pad that maps no gyro axis does not claim a gyroscope.
- Add `configs/gamesir.json`, and make `main` load the config and log `<source>: N keys, M axes` for each input.
- Hint: `#[serde(try_from = "(String, Button)")]` tells serde to read that type first and then convert, and an `Err` from the conversion becomes the error message.
- Hint: do not use an `#[serde(untagged)]` enum for the two shapes of axis entry. When it fails, serde says only `data did not match any variant`, and loses the reason.

### Check your work

```bash
cargo test
cargo run -- configs/gamesir.json
```

```text
running 18 tests
test result: ok. 18 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

```text
[2026-12-24T08:10:45Z INFO  gamepad_remapper] /dev/input/by-id/usb-3537_GameSir-G7_Pro-event-joystick: 11 keys, 8 axes
[2026-12-24T08:10:45Z INFO  gamepad_remapper] /dev/input/by-id/usb-3537_GameSir-G7_Pro-if01-event-kbd: 5 keys, 0 axes
[2026-12-24T08:10:45Z INFO  gamepad_remapper] /dev/input/by-id/usb-3537_GameSir-G7_Pro-if01-event-mouse: 0 keys, 2 axes
```

The program does not open those devices yet, so it works on a machine that has no GameSir. Now break the config on purpose. I changed one thing in a copy of the file each time:

![Three typos and the message each one gets](./images/term-config-errors.png)

![Each typo, one after the other, with the message it gets](./images/gp-config-errors.gif)

*The same three runs, one at a time: each message names the thing and the line.*

*A typo in a key name, in an axis name and in the serial number, each reported with its line and column.*

Commit it as `03 Reading The Settings File`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/ef895b361246fbd517ce578167efe979bb46abe5">Code review: 03 Reading The Settings File</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/ef895b361246fbd517ce578167efe979bb46abe5.patch">Patch for step 3</a>
</div>

### Code review

The build script reads the header. Its two functions: `read_defines` collects every `#define` and resolves names that point at names, and `main` writes the three lookups (and says what to install if the header is missing):

```rust build.rs
/// Collect every "#define NAME value" from the header. Values are hex, decimal, or
/// the name of another define (an alias), and aliases are resolved after all lines are
/// read, so the order of lines in the header does not matter.
fn read_defines(text: &str) -> HashMap<String, u16> {
    let mut numbers: HashMap<String, u16> = HashMap::new();
    let mut aliases: Vec<(String, String)> = Vec::new();

    for line in text.lines() {
        let mut words = line.split_whitespace();
        // Everything that is not a #define (comments, include guards, blank lines)
        // is skipped.
        if words.next() != Some("#define") {
            continue;
        }
        let (Some(name), Some(value)) = (words.next(), words.next()) else {
            continue;
        };
        if let Some(hex) = value.strip_prefix("0x") {
            if let Ok(n) = u16::from_str_radix(hex, 16) {
                numbers.insert(name.to_string(), n);
            }
        } else if let Ok(n) = value.parse::<u16>() {
            numbers.insert(name.to_string(), n);
        // A value that is a plain name is an alias such as "#define BTN_A
        // BTN_SOUTH". Remember it and resolve it once every number is known.
        } else if value.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            aliases.push((name.to_string(), value.to_string()));
        }
    }

    // Aliases can point at other aliases, so keep resolving until a whole pass
    // learns nothing new.
    loop {
        let before = numbers.len();
        for (name, target) in &aliases {
            if let Some(&n) = numbers.get(target) {
                numbers.entry(name.clone()).or_insert(n);
            }
        }
        if numbers.len() == before {
            break;
        }
    }
    numbers
}

/// Read the header, write $OUT_DIR/codes.rs, which src/codes.rs pulls in with
/// include!.
fn main() {
    // Tell cargo when to run this script again: when it changes, when the override
    // variable changes, and when the header itself changes (a kernel headers update).
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=INPUT_EVENT_CODES_H");

    let path = env::var("INPUT_EVENT_CODES_H").unwrap_or_else(|_| HEADER.to_string());
    println!("cargo:rerun-if-changed={path}");
    // Without the header there is nothing to generate, so stop the build with a
    // message that says which package to install.
    let text = fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "cannot read {path}: {e}\n\
             Install the Linux kernel headers (linux-api-headers, linux-libc-dev, \
             kernel-headers) or point INPUT_EVENT_CODES_H at a copy of the file."
        )
    });

    let codes = read_defines(&text);

    let mut out = String::from("// Generated by build.rs from input-event-codes.h. Do not edit.\n\n");
    // For each group, the name-to-number function.
    for (function, prefixes) in GROUPS {
        let mut names: Vec<(&String, u16)> = codes
            .iter()
            .filter(|(name, _)| prefixes.iter().any(|p| name.starts_with(p)))
            // *_MAX and *_CNT are sizes of tables in the kernel, not real buttons or
            // axes.
            .filter(|(name, _)| !name.ends_with("_MAX") && !name.ends_with("_CNT"))
            .map(|(name, value)| (name, *value))
            .collect();
        // Sorted, so that the generated file is the same on every build.
        names.sort();

        // A plain match on string literals: the compiler turns it into a fast
        // lookup, and an unknown name is simply None.
        writeln!(out, "pub fn {function}(name: &str) -> Option<u16> {{").unwrap();
        writeln!(out, "    Some(match name {{").unwrap();
        for (name, value) in names {
            writeln!(out, "        {name:?} => {value},").unwrap();
        }
        writeln!(out, "        _ => return None,").unwrap();
        writeln!(out, "    }})").unwrap();
        writeln!(out, "}}\n").unwrap();
    }

    let target = PathBuf::from(env::var("OUT_DIR").unwrap()).join("codes.rs");
    fs::write(target, out).unwrap();
}
```

`KeyEntry` is the `try_from` idea in its smallest form. serde reads the two item array `["BTN_SOUTH", "south"]` as a `(String, Button)`, the `Button` half is already checked against our names, and then *our* code looks the string up:

```rust src/config.rs
/// One line like ["BTN_SOUTH", "south"]: when the device reports key 0x130, press
/// south. The file holds a name, but we keep the number, because that is what the device
/// sends.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(try_from = "(String, Button)")]
pub struct KeyEntry {
    pub code: u16,
    pub button: Button,
}

/// serde reads the pair, and this turns the name into its code. An unknown name
/// becomes an error that quotes the name, and serde adds the line and column.
impl TryFrom<(String, Button)> for KeyEntry {
    type Error = String;

    fn try_from((name, button): (String, Button)) -> Result<Self, String> {
        let code = codes::parse_key(&name).ok_or_else(|| format!("unknown key name {name:?}"))?;
        Ok(KeyEntry { code, button })
    }
}
```

The axis entries come in two shapes, `["ABS_X", "lthumb_x"]` and `["REL_X", "yaw_diff", 1023, -1023]` (the last two numbers are a range). I wrote that first as an untagged enum, and it works until someone types `left_stik`, when the message is `data did not match any variant of untagged enum`. So the entry is taken as a loose list of JSON values and picked apart by hand, which is a few lines more and an error worth having:

```rust src/config.rs
/// The two shapes mix strings and numbers, so serde hands us a loose list and we
/// check it by hand. That way each mistake gets its own message instead of serde's "did not
/// match".
impl TryFrom<Vec<serde_json::Value>> for AxisEntry {
    type Error = String;

    fn try_from(items: Vec<serde_json::Value>) -> Result<Self, String> {
        if items.len() != 2 && items.len() != 4 {
            return Err(format!("an axis needs 2 or 4 items, got {}", items.len()));
        }
        let name = items[0].as_str().ok_or("the first item of an axis must be a name")?;
        // The second item must be one of our axis names (see Axis in state.rs).
        let axis: Axis = serde_json::from_value(items[1].clone())
            .map_err(|_| format!("{name}: unknown axis {}", items[1]))?;

        // With four items, the last two are the device's own range for this axis.
        let src = if items.len() == 4 {
            let number = |v: &serde_json::Value| v.as_i64().and_then(|n| i32::try_from(n).ok());
            let (Some(min), Some(max)) = (number(&items[2]), number(&items[3])) else {
                return Err(format!("{name}: the range must be two whole numbers"));
            };
            // A range with no width would make remap divide by zero.
            if min == max {
                return Err(format!("{name}: a range from {min} to {max} has no width"));
            }
            Some(AxisRange::new(min, max))
        } else {
            None
        };

        // The name decides the kind: an ABS_ name is absolute, a REL_ name is
        // relative.
        if let Some(code) = codes::parse_abs_axis(name) {
            Ok(AxisEntry { kind: AxisKind::Abs, code, axis, src })
        } else if let Some(code) = codes::parse_rel_axis(name) {
            Ok(AxisEntry { kind: AxisKind::Rel, code, axis, src })
        } else {
            Err(format!("unknown axis name {name:?}"))
        }
    }
}
```

What the pad can do is worked out from what the config feeds it:

```rust src/config.rs
    /// Work out what the virtual pad has, from what the inputs map. A pad with no
    /// gyro lines must not tell games it has a gyro.
    pub fn derive_features(&self) -> EnabledFeatures {
        let mut enabled = EnabledFeatures::default();

        // Every button and axis mapped by any device.
        for input in &self.inputs {
            enabled.buttons.extend(input.keys.iter().map(|k| k.button));
            enabled.axes.extend(input.axes.iter().map(|a| a.axis));
        }

        let has = |axis| enabled.axes.contains(&axis);
        let mut features = Vec::new();
        if has(Axis::LeftThumbX) || has(Axis::LeftThumbY) {
            features.push(Feature::LeftStick);
        }
        if has(Axis::RightThumbX) || has(Axis::RightThumbY) {
            features.push(Feature::RightStick);
        }
        if has(Axis::Lt) {
            features.push(Feature::LeftTrigger);
        }
        if has(Axis::Rt) {
            features.push(Feature::RightTrigger);
        }
        // The gyro and the accelerometer travel together in the report, so one
        // brings the other.
        if has(Axis::YawDiff) || has(Axis::PitchDiff) {
            features.push(Feature::Gyroscope);
            features.push(Feature::Accelerometer);
        }
        enabled.has_dpad = has(Axis::DpadX) || has(Axis::DpadY);
        enabled.features.extend(features);
        enabled
    }
```

and the tests check typos by name, and a pad without a gyro:

```rust src/config.rs
    /// A typo in a key name or an axis name ends up in the error message.
    #[test]
    fn typos_are_reported_by_name() {
        let err = Config::parse(&with_input(r#"{"source":"/x","keys":[["BTN_SOTH","south"]]}"#)).unwrap_err();
        assert!(err.to_string().contains("BTN_SOTH"), "{err}");

        let err = Config::parse(&with_input(r#"{"source":"/x","axes":[["ABS_X","left_stik"]]}"#)).unwrap_err();
        assert!(err.to_string().contains("left_stik"), "{err}");
    }

    /// One stick and one button: only the left stick is claimed, and there is no
    /// d-pad.
    #[test]
    fn a_pad_without_gyro_does_not_claim_one() {
        let config = Config::parse(&with_input(
            r#"{"source":"/x","axes":[["ABS_X","lthumb_x"]],"keys":[["BTN_SOUTH","south"]]}"#,
        ))
        .unwrap();
        let enabled = config.derive_features();
        assert_eq!(enabled.features.len(), 1);
        assert!(enabled.features.contains(&Feature::LeftStick));
        assert!(!enabled.has_dpad);
    }
```

### Task: break it on purpose

Make a copy of `configs/gamesir.json`, change one thing in each of these ways, and predict the message before you run it: (a) delete the comma after the `"gyro_max"` line; (b) add `"surprise": true` at the top level; (c) put `"inputs": []`.

<details>
<summary>Solution</summary>

(a) serde_json reports a plain syntax error with a line and column: ``expected `,` or `}` at line 5 column 5``. (b) **Nothing happens.** Unknown fields are ignored by default, which is what you want in a config that may grow. If you would rather be told, `#[serde(deny_unknown_fields)]` on `Config` makes (b) an error. (c) The file is valid JSON and valid for serde, so *we* refuse it: `Config::parse` checks `inputs.is_empty()` and stops with the message from the assignment. A parser's job ends at the grammar. The meaning is your job.

</details>

## The chapter in brief

- A **build script** can turn a header file into Rust. It is the right tool when a list is long, official and somebody else's.
- Keep `ABS_` and `REL_` names in separate lookups. The same number means different things.
- `#[serde(try_from = ...)]` turns a pair or a string in JSON into a checked value, with an error that names the typo. An `untagged` enum does not, so avoid it where the error matters.
- Make the virtual pad claim only what the config can feed.

**Next:** [Chapter 3](./03-the-bytes-a-game-reads.md) is the one the whole project is for, the bytes of the report.
