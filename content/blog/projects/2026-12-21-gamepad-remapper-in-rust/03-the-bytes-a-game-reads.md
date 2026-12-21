---
title: "5. The Bytes a Game Reads"
---

Here is the chapter the whole project is for. A game does not know what a "south button" is. It reads a block of bytes from a device, sixty times a second or a thousand, and the position of every bit in that block decides what it sees. If bit 0 of byte 3 is set, the player is pressing the bottom face button. Nothing else says so.

So the next job is to write two functions that turn our idea of a controller (chapter 2) into those bytes, with no device in sight. This is the part of the project where I want you to slow down, because it is where a single wrong index is a bug that no compiler will ever find for you.

## Who decides the layout?

Somebody has to say "byte 7 is the left stick". For this project it is **SInput**, an open gamepad protocol from Handheld Legend ([documented here](https://docs.handheldlegend.com/s/sinput)), which SDL, the library behind a great many games, already understands. It means we do not have to write a driver for any game: a device that speaks SInput is recognised on arrival.

There are two messages in it:

- The **input report**: 64 bytes, sent every time something changes. Buttons, sticks, triggers, gyro.
- The **features answer**: 24 bytes, sent once when the game asks "what can you do?". Which buttons exist, whether there is a gyro, and what kind of pad to show on screen.

![The 64 byte input report, drawn out](./images/report-layout.svg)

The picture is worth a minute. Byte 0 is a report number (always 1). Bytes 3 to 6 are 32 buttons, one bit each, so one *button* costs one *bit* and a whole pad fits in four bytes. The sticks and triggers are two bytes each, little endian, so a stick at full right is `FF 7F`, which reads 0x7FFF = 32767.

Two details that look odd and are not:

- The **d-pad is not an axis here**. It is four more button bits (up 4, down 5, left 6, right 7). Our chapter 2 type has a d-pad axis from -1 to 1 because that is how the pad reports it, so we must convert.
- A **resting trigger reads -32767**, not 0. The report puts triggers on the same signed scale as the sticks, with "not pressed" at the bottom. Remember this one, because it is exactly the kind of thing a test should insist on.

## Step 4: the plan, before any code

> **Commit 04: The Bytes A Game Reads.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/21ec78485d304220675290886eeeca6cec860207).

Do you remember the test habit from chapter 2? We are going to do it harder here. I did not guess the expected bytes. I took a config, worked the answer out **by hand on paper**, wrote that into the test, and only then wrote the function. When it passes you know the code and the spec agree, because the spec was written by a different part of your brain.

This is the habit I want you to take from the chapter: keep the byte-building code *pure*, so a test can call it without a device, and check it against bytes written out in the test. Only after those pass do we plug it into something real.

**Assignment.** In `src/sinput.rs`:

1. The enums that the config names: `PhysicalType` (what the game's on-screen icon will look like; `Xbox360` is 2) and `FaceStyle` (which letters go on the face buttons; `Xbox` is 1), plus `Feature` and an `EnabledFeatures` struct that holds the sets from chapter 2.
2. `build_input_report(&ControllerState) -> [u8; 64]`.
3. `build_features_payload(&EnabledFeatures, &OutputConfig, gyro_max) -> [u8; 24]`.

Write these tests first, one at a time, and let each one fail before you make it pass. They are short on purpose.

### Test 1: nothing pressed

```rust src/sinput.rs
#[test]
fn a_resting_controller() {
    let report = build_input_report(&ControllerState::new());
    assert_eq!(report[0], 0x01);
    assert_eq!(&report[3..7], &[0, 0, 0, 0], "no buttons held");
    for stick in [7, 9, 11, 13] {
        assert_eq!(read_i16(&report, stick), 0);
    }
    assert_eq!(read_i16(&report, 15), -32767); // left trigger
    assert_eq!(read_i16(&report, 17), -32767); // right trigger
}
```

(`read_i16` is a two line helper in the test module: `i16::from_le_bytes([bytes[at], bytes[at + 1]])`.)

### Test 2: a button is a bit

```rust src/sinput.rs
#[test]
fn buttons_set_their_own_bit() {
    let mut state = ControllerState::new();
    state.set_button(Button::South, Dir::Down);
    state.set_button(Button::R5, Dir::Down);
    let report = build_input_report(&state);
    assert_eq!(report[3], 0b0000_0001);
    assert_eq!(report[4], 0);
    assert_eq!(report[5], 0b0010_0000, "R5 is bit 21, the sixth bit of byte 5");
}
```

Look at the last line. Bit 21 is not in byte 21. It is in byte `3 + 21/8 = 5`, at position `21 % 8 = 5`. The first time I wrote this I put the whole thing in the wrong byte, and the test is what told me.

<details>
<summary>Hint: one helper does all the bit work</summary>

```rust src/sinput.rs
fn set_bit(bytes: &mut [u8], bit: usize) {
    bytes[bit / 8] |= 1 << (bit % 8);
}
```

Call it on `&mut report[3..7]`, so that "bit 21" means "bit 21 of the button block" and you never add the 3 by hand. A `button_bit(Button) -> usize` function, a `match` with one line per button, holds the table from the SInput page (South 0, East 1, West 2, North 3, left stick 8, right stick 9, left bumper 10, right bumper 11, Start 16, Select 17, Mode 18, Share 19, and the paddles).

</details>

### Test 3: the d-pad is four buttons

```rust src/sinput.rs
#[test]
fn the_dpad_is_four_buttons() {
    let mut state = ControllerState::new();
    state.set_axis(Axis::DpadX, -1);
    assert_eq!(build_input_report(&state)[3], 0x40, "left is bit 6");
    state.set_axis(Axis::DpadX, 1);
    state.set_axis(Axis::DpadY, 1);
    assert_eq!(build_input_report(&state)[3], 0x80 | 0x20, "right and down");
}
```

### Test 4: stretching onto the wire scale

Sticks and triggers need the stretching function you wrote in chapter 2, once more, because the target is the report's scale and not ours. A trigger at 0 must give -32767 and a trigger all the way down must give +32767. If a number lands outside the scale, **clamp it and log a warning**; do not wrap around. A stick that suddenly reads -32768 when you push it a bit too far is the kind of bug that makes a game character walk off a cliff.

<details>
<summary>Solution (the whole axis function)</summary>

```rust src/sinput.rs
fn write_axis(report: &mut [u8; INPUT_REPORT_SIZE], axis: Axis, value: i32) {
    // The d-pad is buttons, not a number.
    match axis {
        Axis::DpadX => { /* -1 sets the left bit, 1 the right bit */ return; }
        Axis::DpadY => { /* -1 up, 1 down */ return; }
        _ => {}
    }

    let offset = match axis {
        Axis::LeftThumbX => 7,
        Axis::LeftThumbY => 9,
        Axis::RightThumbX => 11,
        Axis::RightThumbY => 13,
        Axis::Lt => 15,
        Axis::Rt => 17,
        Axis::AccelY => 25,
        Axis::PitchDiff => 29,
        Axis::YawDiff => 33,
        Axis::DpadX | Axis::DpadY => unreachable!("handled above"),
    };

    let wire = AxisRange::new(-i32::from(i16::MAX), i32::from(i16::MAX));
    let stretched = AxisRange::remap(value, axis.canonical_range(), wire);
    let clamped = stretched.clamp(wire.min, wire.max);
    if clamped != stretched {
        log::warn!("{axis:?} value {stretched} is off the scale, clamping");
    }
    report[offset..offset + 2].copy_from_slice(&(clamped as i16).to_le_bytes());
}
```

(The real one has one more detail: the gyro and accelerometer axes keep their own scale as the target instead of the stick one. The full version is in the commit.)

Do not trust the `as i16`. It is safe *here* because the line above clamped into range. Without that line `as` would quietly wrap. That is why the clamp comes before it, and why the test with the too-large number is not optional.

</details>

### Test 5: the answer to "what can you do?"

Now the 24 byte features payload. Here the test is the *hand-decoded bytes* from before, for the GameSir example config. Read it slowly, one comment at a time, and notice that every line is something you can check against the SInput page:

```rust src/sinput.rs
let expected = [
    0x00, 0x00,             // protocol version
    0xFC, 0x00,             // accel, gyro, left stick, right stick, left trigger, right trigger
    0x07,                   // physical type: nintendo switch pro
    0x1F,                   // face style hid (0 << 5) | generic dynamic (0x1f)
    0xE8, 0x03,             // 1000 microseconds between reports, little endian
    0x08, 0x00,             // accelerometer range: 8 G
    0xF0, 0x0A,             // gyro range: 2800 degrees per second
    0xFF, 0xCF, 0x3F, 0x00, // which buttons exist
    0x00, 0x00,             // no touchpads
    0xCA, 0xFE, 0xF0, 0x0D, 0xFF, 0xFF, // serial number
];
assert_eq!(payload, expected);
```

Two things in there deserve explaining. `0xFC` is the feature flags: bits 2 to 7 set, which is accelerometer, gyroscope, the two sticks and the two triggers, and bits 0 and 1 (rumble, player LED) clear because we do not do those. And the face style shares a byte with a fixed pattern: `(style << 5) | 0x1F`. For the `xbox` style that makes `0x3F`, and the game then draws **A, B, X, Y** on the face buttons instead of ✕ ○ □ △. That one byte is how this project presents itself as an Xbox pad.

### Task: decode a payload yourself

Now the one for *our* pad. This is the payload the finished program sends for `configs/xbox-style.json` (the Kreo pad, which has no gyro and no paddles):

```text
00 00  F0 00  02  3F  E8 03  08 00  D0 07  FF 0F 07 00  00 00  0B AD C0 DE 00 01
```

Before reading on, answer: (a) which features does it claim? (b) what does the `02` mean and what does the `3F` change on screen? (c) what is the gyro range? (d) which button bits exist, and why does the third button byte say `07`?

<details>
<summary>Solution</summary>

(a) `F0` is bits 4 to 7: left stick, right stick, left trigger, right trigger. No accelerometer or gyro bit, because the config maps none, which is what `derive_features` was for in chapter 2. (b) `02` is `Xbox360`; `3F` is style 1 shifted left five, plus the fixed `1F`, so a game shows Xbox letters. (c) `D0 07` little endian is 0x07D0 = 2000 degrees per second. It is written even though there is no gyro; the config's `gyro_max` is simply copied. (d) `FF 0F 07 00`: byte 0 is `FF` (face buttons 0 to 3 and the d-pad's four bits, which `has_dpad` turns on); byte 1 is `0F` (left and right stick clicks and both bumpers, bits 8 to 11); byte 2 is `07`, bits 16, 17, 18, which are **Start, Select and Mode**, the three buttons in the middle of the pad. No Share, no paddles.

</details>

### Big Task: a second opinion

Write a test that builds the payload for **any** config and checks the *rules* instead of one fixed answer: bytes 18 to 23 are the serial, byte 4 is the physical type, byte 5's low five bits are `1F`. A fixed example catches a particular mistake, and a rule catches the whole family of them. Then add one more: change one button in the config, and check that **exactly one bit** of the payload changed.

### Try it

```bash
cargo test sinput
```

```text
running 6 tests
test sinput::tests::a_full_trigger_and_a_full_stick ... ok
test sinput::tests::a_resting_controller ... ok
test sinput::tests::buttons_set_their_own_bit ... ok
test sinput::tests::features_for_the_gamesir_example ... ok
test sinput::tests::gyro_goes_to_the_right_places ... ok
test sinput::tests::the_dpad_is_four_buttons ... ok

test result: ok. 6 passed
```

(The two names I did not show above, `a_full_trigger_and_a_full_stick` and `gyro_goes_to_the_right_places`, check the ends of the stick and trigger scales and where the gyro lands. Write them in the same way. The whole tree has 24 tests at this step.) There is still no device, no root and no pad. The whole chapter is bytes and decisions, and it is already checked.

Commit as `04 The Bytes A Game Reads`.


## The chapter in brief

- A game reads **bits at fixed positions**. A table of "which bit is which" is the whole contract.
- Keep the byte building as **plain functions from data to bytes**. They need no device, so they can be tested to the last bit.
- **Work the expected bytes out by hand** and write them in the test before you write the code.
- Clamp before you cast. `as` wraps without telling you.
- One byte, `(style << 5) | 0x1F`, is what makes a game draw Xbox letters.

**Next:** [Chapter 4](./04-listening-to-a-real-gamepad.md). The bytes are ready. Time to plug the pad in and watch it speak.
