---
title: "2. Words, a Memory and a Settings File"
---


Every program like this one has a moment where it stops dealing with the outside world and starts dealing with its own idea of the thing. This chapter is that idea. We are going to write down, in Rust types, what a controller *is*, and a place to remember what it looks like right now. There will be no device, no file and no `unsafe` anywhere in it, and so, for the first time, tests.

## Step 2: buttons, axes and a place to keep them

> **Commit 02: Words And A Memory For The Controller.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/c0432c4d8a2d9d76eeca2a935cc5ed5c1b26b8ae).

**Assignment.** In a new file `src/state.rs`:

1. An enum **`Button`** with sixteen members, named by compass direction for the diamond (`North`, `South`, `East`, `West`) and plainly for the rest (`LeftBumper`, `RightBumper`, `LeftStick`, `RightStick`, `Select`, `Start`, `Share`, `Mode`, and four paddles `L4`, `R4`, `L5`, `R5`).
2. An enum **`Axis`**: the four thumb directions, two triggers (`Lt`, `Rt`), the d-pad's two axes, the gyro's `YawDiff` and `PitchDiff`, and `AccelY`.
3. A function that **stretches a number from one scale to another**.
4. A struct **`ControllerState`** that remembers which buttons are down and what each axis says.

### Why compass names

An Xbox pad has A, B, X, Y. A PlayStation pad has cross, circle, square, triangle, in the same four places. A Nintendo pad has B, A, Y, X in the same four places *but with the letters moved*. If you call a button "A", you have to decide whose A. So the vocabulary here uses *where the button is*: **south** is the one at the bottom. That is also the name the Linux kernel uses (`BTN_SOUTH`), which turns out to matter a great deal in [chapter 7](./07-a-window-to-watch-it.md).

### The scale problem

Devices disagree about numbers. A trigger is 0 to 255 on one pad and 0 to 1023 on the next. A stick runs from -32768 to 32767 on one pad and from 0 to 255 on another, with the middle at 128. If everything in the program used the device's own numbers, every place that touched an axis would need to know which device it was. So we pick **one scale for each kind of axis** and convert once, on the way in. For the sticks it is -32767 to 32767, for the triggers 0 to 32767, for the d-pad -1 to 1.

That makes the stretching function the heart of this chapter. Write the tests first. This is a rule I would like you to keep all the way to the end:

```rust src/state.rs
#[cfg(test)]
mod tests {
    use super::*;

    const BYTE: AxisRange = AxisRange::new(0, 255);
    const TRIGGER: AxisRange = AxisRange::new(0, 32767);

    #[test]
    fn same_range_changes_nothing() {
        assert_eq!(AxisRange::remap(123, BYTE, BYTE), 123);
    }

    #[test]
    fn ends_land_on_ends() {
        assert_eq!(AxisRange::remap(0, BYTE, TRIGGER), 0);
        assert_eq!(AxisRange::remap(255, BYTE, TRIGGER), 32767);
    }

    #[test]
    fn a_backwards_source_flips_the_axis() {
        // The gyro mouse in the example config is declared as 1023 down to -1023.
        let mouse = AxisRange::new(1023, -1023);
        let canon = Axis::YawDiff.canonical_range();
        assert_eq!(AxisRange::remap(1023, mouse, canon), -32767);
        assert_eq!(AxisRange::remap(-1023, mouse, canon), 32767);
    }

    #[test]
    fn big_values_do_not_overflow() {
        let wide = AxisRange::new(i32::MIN, i32::MAX);
        let _ = AxisRange::remap(i32::MAX, wide, TRIGGER);
    }
}
```

Make them pass. **Hints:** the formula is `(value - src.min) * dst_span / src_span + dst.min`. The last test is the reason the function takes `i32` and does its sums in `i64`: `i32::MAX * 32767` does not fit in an `i32`, and in a debug build Rust would stop the program there. The third test is not strange cleverness, it is free: if the source range runs backwards, `src_span` is negative and the answer comes out flipped. That is how a config will invert an axis later.

<details>
<summary>Solution</summary>

```rust src/state.rs
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AxisRange {
    pub min: i32,
    pub max: i32,
}

impl AxisRange {
    pub const fn new(min: i32, max: i32) -> Self {
        AxisRange { min, max }
    }

    pub fn remap(value: i32, src: AxisRange, dst: AxisRange) -> i32 {
        if src == dst {
            return value;
        }
        let src_span = i64::from(src.max) - i64::from(src.min);
        let dst_span = i64::from(dst.max) - i64::from(dst.min);
        let shifted = i64::from(value) - i64::from(src.min);
        (shifted * dst_span / src_span + i64::from(dst.min)) as i32
    }
}
```

Integer division in Rust truncates toward zero, which is what we want. `as i32` at the end cannot lose anything here, because the answer lies within `dst` for any `value` within `src`.

</details>

A second thing in the tests deserves a second look: `Axis::YawDiff.canonical_range()`. Each axis knows its own scale:

```rust src/state.rs
pub fn canonical_range(self) -> AxisRange {
    match self {
        Axis::LeftThumbX | Axis::LeftThumbY | Axis::RightThumbX | Axis::RightThumbY
        | Axis::YawDiff | Axis::PitchDiff | Axis::AccelY => AxisRange::new(-32767, 32767),
        Axis::Lt | Axis::Rt => AxisRange::new(0, 32767),
        Axis::DpadX | Axis::DpadY => AxisRange::new(-1, 1),
    }
}
```

The compiler checks that the `match` covers every axis. If you add a twelfth one later and forget its range, the build fails. That is the real reason to use an enum here instead of strings.

## A memory for the controller

Now the place to remember. Two decisions to make before you write it:

- **Buttons** are on or off. Sixteen of them fit in a single `u32`, one bit each. `1 << (button as u32)` is the bit for a button, because a fieldless enum casts to its position.
- **Axes** are numbers, so `[i32; 11]`, indexed the same way.

A device will tell the state about things happening, so the state needs one way in. Make it an enum:

```rust src/state.rs
pub enum Action {
    Analog { axis: Axis, value: i32 },
    Digital { button: Button, dir: Dir },
}
```

and a method `push_action(&mut self, Action)`. Write the second test before you write the method:

```rust src/state.rs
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
```

This test says something that is easy to miss. A stick says "I am *here*", so the newest value wins. A gyroscope says "I turned *this much since last time*", so two reports between two ticks must be **added**, or a quick flick that arrives as two events turns half as far as it should. And once we have reported the movement to the game, it has to be forgotten (`clear_motion`), or the camera would keep spinning at the same speed forever.

<details>
<summary>Solution</summary>

```rust src/state.rs
pub fn push_action(&mut self, action: Action) {
    match action {
        Action::Digital { button, dir } => self.set_button(button, dir),
        Action::Analog { axis, value } => match axis {
            Axis::YawDiff | Axis::PitchDiff => self.axes[axis as usize] += value,
            _ => self.axes[axis as usize] = value,
        },
    }
}

pub fn set_button(&mut self, button: Button, dir: Dir) {
    let bit = 1 << (button as u32);
    match dir {
        Dir::Down => self.buttons |= bit,
        Dir::Up => self.buttons &= !bit,
    }
}
```

The constructor does one more thing worth a comment: the accelerometer's y starts at `-(i16::MAX / 8)`, one G pulling down on a sensor with a range of eight. A pad lying on a table feels gravity, and a game that sees zero on all three accelerometer axes may decide the pad is falling.

</details>

### Task: a seventeenth button

Add a button `Touchpad` and see which places the compiler makes you visit. Do not run the program, only `cargo build`.

<details>
<summary>Solution</summary>

Only `Button::ALL`, if you wrote one (the array length is part of its type, so the compiler also complains if it does not have 17 entries). Later chapters will add two more places: the table that says which bit of the report a button owns, and its label in the window. Each time, a `match` with no wildcard arm is what points you to it. Keep `match` free of `_ =>` arms when you are matching an enum you own.

</details>

### Try it

```bash
cargo test
```

You should see eight tests pass. (The screenshot in [chapter 9](./09-looking-back.md) shows the full list at the end of the project, 61 of them.)

Commit as `02 Words And A Memory For The Controller`.


### Halfway: in brief

- Convert every axis to **one scale on the way in**, so the rest of the program never has to know whose pad it is.
- Do the sums in `i64`; a backwards range flips an axis for free.
- Positions replace, motion adds, and motion is forgotten once reported.
- Compass names say *where* a button is, not whose logo is on it.

---

## Reading the settings

> **Commit 03: Reading The Settings File.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/73aa6bf876c43960314241a628d57b99029a6ced).

The program needs to be told which device to read, and what each of its buttons and axes should become. That is a settings file, and this chapter teaches the program to read one, with three small problems hiding in it: the kernel's names, files that people type by hand, and working out what the finished controller can do.

### What the file looks like

This is the shape of a config, in the form it has for the pad on my desk (shortened). At this step the repository carries one full example, `configs/gamesir.json`, a pad with paddles and a gyro. The Xbox-style file for the Kreo pad arrives in chapter 4, once we have a real pad to look at.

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

The top says what the **virtual** pad claims to be. `inputs` lists the **real** devices to read: where to find each one, and for every key and axis, what it means. `["BTN_SOUTH", "south"]` reads "when this device sends key `BTN_SOUTH`, press our `south` button".

Three things have to be done with that text before the program can use it:

1. Turn `"BTN_SOUTH"` into the number the kernel actually sends.
2. Turn the JSON into Rust values, and give a good error when someone typed it wrong.
3. Work out what the virtual pad can do, from what the config feeds it.

### Step 3a: the kernel's names

The kernel reports `0x130`. People want to type `BTN_SOUTH`. The only complete list of which is which is a C header file on your disk, with about seven hundred lines like these:

```c /usr/include/linux/input-event-codes.h
#define BTN_GAMEPAD   0x130
#define BTN_SOUTH     0x130
#define BTN_A         BTN_SOUTH
#define KEY_1         2
```

We could type the table by hand. We would get it wrong, and miss the keys somebody wants next month. Rust has a better tool for this exact job, a **build script**. A file called `build.rs` next to `Cargo.toml` is compiled and run *before* your crate is compiled, and whatever it writes into the output folder you can include. So: read the header, write a Rust file full of `match` arms, include it.

**Assignment.** Write `build.rs` so that it produces three functions, `parse_key(&str) -> Option<u16>`, `parse_abs_axis` and `parse_rel_axis`, from the header at `/usr/include/linux/input-event-codes.h`. Then `src/codes.rs` includes the result and tests it.

Some things to think about first:

- **Three functions, not one**, because `ABS_X` and `REL_X` are both 0. A pad's left stick and a mouse's sideways movement have the same code and mean different things. Which function you call says which one you mean.
- A line is `#define NAME VALUE`. A value is a decimal number, a hex number, or *another name* (`BTN_A`). Names can point at names, so resolve in a loop until nothing new resolves. Skip anything fancier, like `(ABS_MAX+1)`.
- `cargo:rerun-if-changed=...` lines tell cargo when the script needs to run again. Without them it reruns on every build.
- If the header is missing the build should **stop with a message that says what to install**, not with "No such file".

The test, which you can write before the script exists:

```rust src/codes.rs
#[test]
fn keeps_axis_kinds_apart() {
    assert_eq!(parse_abs_axis("ABS_HAT0X"), Some(0x10));
    assert_eq!(parse_rel_axis("REL_X"), Some(0));
    // ABS_X and REL_X are both 0, but each must only be found by its own function.
    assert_eq!(parse_abs_axis("REL_X"), None);
    assert_eq!(parse_key("ABS_X"), None);
}
```

<details>
<summary>Hint: the part that took me a minute</summary>

Reading the header is two passes in one loop. Anything that is a number goes straight in a map. Anything that looks like a name goes in a list of aliases. After the loop, keep going over the list of aliases, inserting any whose target is now in the map, and stop when a whole pass added nothing:

```rust build.rs
loop {
    let before = numbers.len();
    for (name, target) in &aliases {
        if let Some(&n) = numbers.get(target) {
            numbers.entry(name.clone()).or_insert(n);
        }
    }
    if numbers.len() == before { break; }
}
```

`BTN_A` appears *after* `BTN_SOUTH` in the header, so one pass would be enough here. But a header is allowed to list them the other way round, and a script that works only by luck of ordering is a trap for the next kernel version.

</details>

The script's output is a file in `OUT_DIR` that looks like this (one arm per name, sorted):

```rust OUT_DIR/codes.rs
pub fn parse_key(name: &str) -> Option<u16> {
    Some(match name {
        "BTN_A" => 304,
        "BTN_SOUTH" => 304,
        // ... 600 more
        _ => return None,
    })
}
```

and `src/codes.rs` is three lines plus tests: `include!(concat!(env!("OUT_DIR"), "/codes.rs"));`. The full script is in the commit.

### Step 3b: the JSON, with errors a person can read

Add `serde` (with its `derive` feature) and `serde_json`. A struct that derives `Deserialize` can be read from JSON by name: `Config`, with the identity of the pad and a `Vec<InputConfig>`. Enums read the same way, from their snake case names, so `#[serde(rename_all = "snake_case")]` on `Button` makes `"left_bumper"` work. The sticks' names (`lthumb_x`) are not what snake case makes from `LeftThumbX`, so those four members carry an explicit `#[serde(rename = "lthumb_x")]`.

The interesting part is `["BTN_SOUTH", "south"]`. It is a *pair*, with a string we must look up, not a struct, and we want a typo to produce an error that **names the typo and where it is**.

serde has a tool for this: `#[serde(try_from = "...")]`. It says "read this other type first, then convert, and if the conversion returns an `Err`, report that as the error":

```rust src/config.rs
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(try_from = "(String, Button)")]
pub struct KeyEntry {
    pub code: u16,
    pub button: Button,
}

impl TryFrom<(String, Button)> for KeyEntry {
    type Error = String;

    fn try_from((name, button): (String, Button)) -> Result<Self, String> {
        let code = codes::parse_key(&name).ok_or_else(|| format!("unknown key name {name:?}"))?;
        Ok(KeyEntry { code, button })
    }
}
```

That is the whole trick. `(String, Button)` is read by serde as a two item JSON array, the `Button` half already checked against our names. Then *our* code checks the string.

#### A mistake worth making once

The axis entries come in two shapes: `["ABS_X", "lthumb_x"]` and `["REL_X", "yaw_diff", 1023, -1023]`, where the last two numbers are the range to use. The obvious thing is an enum with two variants and `#[serde(untagged)]`, which tells serde to "try each in turn". I wrote that first, and it works. Until someone types `left_stik`:

```text
data did not match any variant of untagged enum RawAxisEntry
```

That is all it says. An untagged enum throws away *why* each attempt failed. So the version in the repository takes the entry as a loose list of JSON values and picks it apart by hand, which is a few more lines and an error that is worth having:

![Three typos and the message each one gets](./images/term-config-errors.png)

Each of those is a real run. Notice the line and column: serde gives them for free, because we returned our errors through its machinery.

#### Task: break it on purpose

Make a copy of `configs/gamesir.json`, change one thing in each of these ways, and predict the message before you run it: (a) delete the comma after the `"gyro_max"` line; (b) add `"surprise": true` at the top level; (c) put `"inputs": []`.

<details>
<summary>Solution</summary>

(a) serde_json says something like *expected `,` or `}` at line 5 column 5*, a plain syntax error. (b) **Nothing happens.** Unknown fields are ignored by default, which is what you want in a config that may grow. If you would rather be told, `#[serde(deny_unknown_fields)]` on `Config` makes (b) an error. (c) The file is valid JSON and valid for serde, so *we* must refuse it: `Config::parse` checks `inputs.is_empty()` and `bail!`s with "the config lists no inputs, so there is nothing to merge". A parser's job ends at the grammar. The meaning is your job.

</details>

### Step 3c: what can the finished pad do?

A game only looks at the parts a controller *says* it has. A pad that claims a gyro and delivers zeros is worse than one that claims none, because a game will happily steer by it. So the virtual pad should claim exactly what the config can feed.

**Assignment.** Write `Config::derive_features()` that looks through all the inputs and returns an `EnabledFeatures`: the set of features (left stick, right stick, left trigger, right trigger, gyroscope, accelerometer), the set of buttons that are mapped, the set of axes that are mapped, and whether there is a d-pad.

Two rules from the SInput document: the gyroscope and accelerometer come as a pair, and a stick is "present" if *either* of its axes is mapped. Write the test with a config that has a left stick and nothing else, and check that only the left stick is claimed.

<details>
<summary>Solution (the core of it)</summary>

```rust src/config.rs
for input in &self.inputs {
    enabled.buttons.extend(input.keys.iter().map(|k| k.button));
    enabled.axes.extend(input.axes.iter().map(|a| a.axis));
}

let has = |axis| enabled.axes.contains(&axis);
if has(Axis::LeftThumbX) || has(Axis::LeftThumbY) {
    features.push(Feature::LeftStick);
}
// ... right stick, triggers ...
if has(Axis::YawDiff) || has(Axis::PitchDiff) {
    features.push(Feature::Gyroscope);
    features.push(Feature::Accelerometer);
}
enabled.has_dpad = has(Axis::DpadX) || has(Axis::DpadY);
```

Use sets for the collections: you only ask "is this one in there", and a button mapped twice should count once.

</details>

#### Try it

```bash
cargo run -- configs/gamesir.json
```

For now it should say nothing at all and exit, since nothing asks it to do anything yet. Check that it understood the file by breaking it as in the Task, and by running `cargo test`: you should now have 18 tests.

Commit as `03 Reading The Settings File`.


### The chapter in brief

- A **build script** can turn a header file into Rust. It is the right tool when a list is long, official and somebody else's.
- Keep `ABS_` and `REL_` names in separate lookups; the same number means different things.
- `#[serde(try_from = ...)]` turns a pair or a string in JSON into a checked value, with an error that names the typo. An `untagged` enum does not, so avoid it where the error matters.
- Make the virtual pad claim only what the config can feed.

**Next:** [Chapter 3](./03-the-bytes-a-game-reads.md) is the one the whole project is for, the bytes of the report.
