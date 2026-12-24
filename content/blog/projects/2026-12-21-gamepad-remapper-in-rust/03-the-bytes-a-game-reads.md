---
title: "3. The Bytes a Game Reads: Reports Worked Out by Hand"
---

The program can describe a controller and read a settings file. Now it has to say something a game understands. A game does not know what a "south button" is. It reads a block of bytes from a device, sixty times a second or a thousand, and the position of every bit in that block decides what it sees. If bit 0 of byte 3 is set, the player is pressing the bottom face button. Nothing else says so.

This chapter writes two functions that turn our idea of a controller (chapter 2) into those bytes, with no device in sight. Go slowly, because here a single wrong index is a bug that no compiler will ever find for you.

## Who decides the layout?

Somebody has to say "byte 7 is the left stick". For this project it is **SInput**, an open gamepad protocol from Handheld Legend ([documented here](https://docs.handheldlegend.com/s/sinput)), which SDL, the library behind a great many games, already understands. We do not have to write a driver for any game: a device that speaks SInput is recognised on arrival.

There are two messages in it:

- The **input report**: 64 bytes, sent every time something changes. Buttons, sticks, triggers, gyro.
- The **features answer**: 24 bytes, sent once when the game asks "what can you do?". Which buttons exist, whether there is a gyro, and what kind of pad to show on screen.

![The 64 byte input report, drawn out](./images/report-layout.svg)

*Byte 0 is the report id, bytes 3 to 6 are the buttons, and each stick or trigger takes two bytes.*

Byte 0 is a report number (always 1). Bytes 3 to 6 are 32 buttons, one bit each, so a *button* costs one *bit* and a whole pad fits in four bytes. The sticks and triggers are two bytes each, little endian, so a stick at full right is `FF 7F`, which reads 0x7FFF = 32767.

Two details look odd and are not:

- The **d-pad is not an axis here**. It is four more button bits (up 4, down 5, left 6, right 7). Our chapter 2 type has a d-pad axis from -1 to 1 because that is how a pad reports it, so we convert.
- A **resting trigger reads -32767**, not 0. The report puts triggers on the same signed scale as the sticks, with "not pressed" at the bottom. A test should insist on this one.

## Work the answer out first

I did not guess the expected bytes. I took a config, worked the answer out **by hand on paper**, wrote that into the test, and only then wrote the function. When the test passes you know the code and the spec agree, because a different part of your brain wrote each. And since the byte-building code is *pure* (data in, bytes out), a test can call it without a device. Only after those pass do we plug it into something real.

One more thing to settle: a `bit` index into the button block is not a byte index into the report. Bit 21 is in byte `3 + 21 / 8 = 5`, at position `21 % 8 = 5`. The first time I wrote the test for it I put the whole thing in the wrong byte, and the test said so.

### Assignment 4: The Bytes A Game Reads

Here is the assignment:

- Create `src/sinput.rs`, with `mod sinput;` in `main.rs`.
- Add the enums the config names: `PhysicalType` (`Xbox360` is 2, `NintendoSwitchPro` is 7), `FaceStyle` (`Xbox` is 1, `Hid` is 0), `Feature`, and an `EnabledFeatures` struct holding the sets from chapter 2. Add `OutputConfig { physical_type, face_style, serial }`. The config's `output_config()` builds it.
- Add `build_input_report(&ControllerState) -> [u8; 64]`: report id 1 in byte 0, buttons in bytes 3 to 6 (South 0, East 1, West 2, North 3, the d-pad's up, down, left, right 4 to 7, the two stick clicks 8 and 9, the bumpers 10 and 11, the paddles L4 and R4 14 and 15, Start 16, Select 17, Mode 18, Share 19, L5 and R5 20 and 21), the left stick at bytes 7 and 9, the right at 11 and 13, the triggers at 15 and 17, accelerometer y at 25, pitch at 29 and yaw at 33.
- A value that lands off the wire scale is clamped, and `log::warn!` says so. It must never wrap.
- Add `build_features_payload(&EnabledFeatures, &OutputConfig, gyro_max) -> [u8; 24]`.
- Write the six tests below first, one at a time, and let each fail before you make it pass.
- Hint: one helper does all the bit work, `set_bit(bytes, bit)`: `bytes[bit / 8] |= 1 << (bit % 8)`. Call it on `&mut report[3..7]`, so "bit 21" means bit 21 of the button block and you never add the 3 by hand.
- Hint: write `as i16` only *after* the clamp, because `as` wraps without telling you.

The tests. The first four are about the input report:

```rust src/sinput.rs
    /// Read one little-endian i16 out of a report.
    fn read_i16(bytes: &[u8], at: usize) -> i16 {
        i16::from_le_bytes([bytes[at], bytes[at + 1]])
    }

    /// At rest: no buttons, sticks centred, triggers at the bottom of the scale, and
    /// 1 G of gravity on the accelerometer.
    #[test]
    fn a_resting_controller() {
        let report = build_input_report(&ControllerState::new());
        assert_eq!(report[0], 0x01);
        assert_eq!(&report[3..7], &[0, 0, 0, 0], "no buttons held");
        for stick in [7, 9, 11, 13] {
            assert_eq!(read_i16(&report, stick), 0);
        }
        assert_eq!(read_i16(&report, 15), -32767);
        assert_eq!(read_i16(&report, 17), -32767);
        assert_eq!(read_i16(&report, 25), -(i16::MAX / 8));
    }

    /// South is bit 0 and R5 is bit 21, and nothing else is set.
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

    /// Left is bit 6, right bit 7 and down bit 5 of the first button byte.
    #[test]
    fn the_dpad_is_four_buttons() {
        let mut state = ControllerState::new();
        state.set_axis(Axis::DpadX, -1);
        assert_eq!(build_input_report(&state)[3], 0x40, "left is bit 6");
        state.set_axis(Axis::DpadX, 1);
        state.set_axis(Axis::DpadY, 1);
        assert_eq!(build_input_report(&state)[3], 0x80 | 0x20, "right and down");
    }

    /// A full trigger reaches the top of the scale, a stick pushed fully left the
    /// bottom.
    #[test]
    fn a_full_trigger_and_a_full_stick() {
        let mut state = ControllerState::new();
        state.push_action(Action::Analog { axis: Axis::Rt, value: 32767 });
        state.push_action(Action::Analog { axis: Axis::LeftThumbX, value: -32767 });
        let report = build_input_report(&state);
        assert_eq!(read_i16(&report, 17), 32767);
        assert_eq!(read_i16(&report, 7), -32767);
    }

    /// Yaw lands at byte 33 and pitch at byte 29.
    #[test]
    fn gyro_goes_to_the_right_places() {
        let mut state = ControllerState::new();
        state.push_action(Action::Analog { axis: Axis::YawDiff, value: 1234 });
        state.push_action(Action::Analog { axis: Axis::PitchDiff, value: -55 });
        let report = build_input_report(&state);
        assert_eq!(read_i16(&report, 33), 1234);
        assert_eq!(read_i16(&report, 29), -55);
    }
```

The look of that last assertion in `buttons_set_their_own_bit` is the point: `R5` is bit 21, the sixth bit of byte 5.

The last one is the *hand-decoded* features payload for the GameSir config. Read it slowly, one comment at a time, and check every line against the SInput page:

```rust src/sinput.rs
    /// The whole features answer for the example config, byte for byte. Each line of
    /// `expected` is one field.
    #[test]
    fn features_for_the_gamesir_example() {
        let config = crate::config::Config::parse(include_str!("../configs/gamesir.json")).unwrap();
        let payload = build_features_payload(&config.derive_features(), &config.output_config(), config.gyro_max);

        let expected = [
            0x00, 0x00, // protocol version
            0xFC, 0x00, // feature bits: accelerometer, gyroscope, both sticks, both triggers
            0x07, // physical type 7, Nintendo Switch Pro
            0x1F, // face style hid (0 << 5), generic sub product 0x1f
            0xE8, 0x03, // 1000 microseconds, little endian
            0x08, 0x00, // 8 G
            0xF0, 0x0A, // 2800 degrees per second
            0xFF, 0xCF, 0x3F, 0x00, // the buttons that exist
            0x00, 0x00, // no touchpads
            0xCA, 0xFE, 0xF0, 0x0D, 0xFF, 0xFF, // serial cafef00dffff
        ];
        assert_eq!(payload, expected);
    }
```

Two lines deserve explaining. `0xFC` is the feature flags: bits 2 to 7 set, which is accelerometer, gyroscope, the two sticks and the two triggers, and bits 0 and 1 (rumble, player LED) clear because we do not do those. And the face style shares a byte with a fixed pattern, `(style << 5) | 0x1F`. For `FaceStyle::Xbox` that makes `0x3F`, and a game then draws **A, B, X, Y** on the face buttons instead of the PlayStation symbols. That one byte is how this project presents itself as an Xbox pad.

### Check your work

```bash
cargo test sinput
```

```text
test sinput::tests::a_resting_controller ... ok
test sinput::tests::features_for_the_gamesir_example ... ok
test sinput::tests::a_full_trigger_and_a_full_stick ... ok
test sinput::tests::buttons_set_their_own_bit ... ok
test sinput::tests::gyro_goes_to_the_right_places ... ok
test sinput::tests::the_dpad_is_four_buttons ... ok
test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 18 filtered out; finished in 0.00s
```

All 24 tests pass with a plain `cargo test`. There is still no device, no root and no pad: the whole chapter is bytes and decisions, and it is already checked. Commit it as `04 The Bytes A Game Reads`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/853fb498f90e9363df481875e1a4850a2a712f21">Code review: 04 The Bytes A Game Reads</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/853fb498f90e9363df481875e1a4850a2a712f21.patch">Patch for step 4</a>
</div>

### Code review

The helpers first. `button_bit` is the table from the SInput page, one line per button, with no wildcard arm so that a new button cannot be forgotten, and `set_bit` is the only bit twiddling in the file:

```rust src/sinput.rs
/// Which of the 32 button bits belongs to each button. The same numbers are used in
/// the input report (which buttons are held) and the features answer (which buttons exist).
/// Bits 4 to 7 are the d-pad, see write_axis.
fn button_bit(button: Button) -> usize {
    match button {
        Button::South => 0,
        Button::East => 1,
        Button::West => 2,
        Button::North => 3,
        Button::LeftStick => 8,
        Button::RightStick => 9,
        Button::LeftBumper => 10,
        Button::RightBumper => 11,
        Button::L4 => 14,
        Button::R4 => 15,
        Button::Start => 16,
        Button::Select => 17,
        Button::Mode => 18,
        Button::Share => 19,
        Button::L5 => 20,
        Button::R5 => 21,
    }
}

/// Switch on bit number `bit`, counting from the lowest bit of the first byte: bit /
/// 8 picks the byte, bit % 8 the place in it.
fn set_bit(bytes: &mut [u8], bit: usize) {
    bytes[bit / 8] |= 1 << (bit % 8);
}
```

`build_input_report` is short because the work is in `write_axis`:

```rust src/sinput.rs
/// The 64 bytes a game reads, built from the controller's state: byte 0 report id,
/// 1-2 unused, 3-6 button bits, 7-18 sticks and triggers (i16 each), 19-22 timestamp
/// (unused), 23-28 accelerometer, 29-34 gyroscope.
pub fn build_input_report(state: &ControllerState) -> [u8; INPUT_REPORT_SIZE] {
    let mut report = [0u8; INPUT_REPORT_SIZE];
    // Report id 1, the main report described by HID_DESCRIPTOR.
    report[0] = 0x01;

    // One bit per held button, in bytes 3 to 6.
    for button in Button::ALL {
        if state.is_pressed(button) {
            set_bit(&mut report[3..7], button_bit(button));
        }
    }
    // Then every axis into its place.
    for axis in Axis::ALL {
        write_axis(&mut report, axis, state.axis(axis));
    }
    report
}

/// Write one axis into the report.
fn write_axis(report: &mut [u8; INPUT_REPORT_SIZE], axis: Axis, value: i32) {
    match axis {
        // The d-pad is an axis for us (-1, 0, 1) but four buttons for the game.
        Axis::DpadX => {
            match value {
                -1 => set_bit(&mut report[3..7], DPAD_LEFT),
                1 => set_bit(&mut report[3..7], DPAD_RIGHT),
                _ => {}
            }
            return;
        }
        Axis::DpadY => {
            match value {
                -1 => set_bit(&mut report[3..7], DPAD_UP),
                1 => set_bit(&mut report[3..7], DPAD_DOWN),
                _ => {}
            }
            return;
        }
        _ => {}
    }

    // The first byte of each axis in the report. Each value is two bytes, little
    // endian.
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

    // The report uses one signed scale for sticks and triggers, so a trigger at rest
    // is at the bottom (-32767), not at 0. Gyro and accelerometer values are already on the
    // report's scale and only need clamping.
    let wire = AxisRange::new(-i32::from(i16::MAX), i32::from(i16::MAX));
    let target = match axis {
        Axis::Lt | Axis::Rt | Axis::LeftThumbX | Axis::LeftThumbY | Axis::RightThumbX | Axis::RightThumbY => wire,
        _ => axis.canonical_range(),
    };
    let stretched = AxisRange::remap(value, axis.canonical_range(), target);
    // Clamp before the cast: `as i16` would quietly wrap a value that is too big to
    // the other end of the scale. The warning makes a config that keeps hitting the edge
    // visible.
    let clamped = stretched.clamp(wire.min, wire.max);
    if clamped != stretched {
        log::warn!("{axis:?} value {stretched} is off the scale, clamping");
    }
    report[offset..offset + 2].copy_from_slice(&(clamped as i16).to_le_bytes());
}
```

Read `write_axis` for its decisions. The d-pad returns early, because it is buttons and not a number. Everything else is stretched with the function from chapter 2 onto the wire scale, clamped, warned about if the clamp changed anything, and only then cast with `as i16`.

The features payload copies the config's choices into the fixed positions of the answer:

```rust src/sinput.rs
/// The answer to a game's "what can you do?", asked once when it opens the device:
/// 0-1 protocol version, 2-3 feature bits, 4 physical type, 5 face style and sub product,
/// 6-7 polling interval in microseconds, 8-9 accelerometer range in G, 10-11 gyroscope
/// range in degrees per second, 12-15 buttons that exist, 16-17 touchpads, 18-23 serial
/// number.
pub fn build_features_payload(
    enabled: &EnabledFeatures,
    output: &OutputConfig,
    gyro_max: u16,
) -> [u8; FEATURES_PAYLOAD_SIZE] {
    let mut payload = [0u8; FEATURES_PAYLOAD_SIZE];

    for &feature in &enabled.features {
        set_bit(&mut payload[2..4], feature_bit(feature));
    }
    payload[4] = output.physical_type as u8;
    // Face style in the top three bits. The low five bits, 0x1f, mean "a generic
    // controller that describes itself with the bits above".
    payload[5] = ((output.face_style as u8) << 5) | 0x1f;
    // We send a report every 1000 microseconds (the 1 ms timer).
    payload[6..8].copy_from_slice(&1000u16.to_le_bytes());
    payload[8..10].copy_from_slice(&ACCEL_MAX_G.to_le_bytes());
    payload[10..12].copy_from_slice(&gyro_max.to_le_bytes());

    for &button in &enabled.buttons {
        set_bit(&mut payload[12..16], button_bit(button));
    }
    // A d-pad is four buttons, bits 4 to 7 of the first button byte.
    if enabled.has_dpad {
        payload[12] |= 0xf0;
    }
    // The serial lets a game tell two of our pads apart.
    payload[18..24].copy_from_slice(&output.serial);
    payload
}
```

### Task: decode a payload yourself

Now one for *our* pad. This is the payload the finished program sends for `configs/xbox-style.json` (the Kreo pad, which has no gyro and no paddles):

```text
00 00  F0 00  02  3F  E8 03  08 00  D0 07  FF 0F 07 00  00 00  0B AD C0 DE 00 01
```

Before reading on, answer: (a) which features does it claim? (b) what does the `02` mean and what does the `3F` change on screen? (c) what is the gyro range? (d) which button bits exist, and why does the third button byte say `07`?

<details>
<summary>Solution</summary>

(a) `F0` is bits 4 to 7: left stick, right stick, left trigger, right trigger. No accelerometer or gyro bit, because the config maps none, which is what `derive_features` was for in chapter 2. (b) `02` is `Xbox360`; `3F` is style 1 shifted left five, plus the fixed `1F`, so a game shows Xbox letters. (c) `D0 07` little endian is 0x07D0 = 2000 degrees per second. It is written even though there is no gyro; the config's `gyro_max` is copied. (d) `FF 0F 07 00`: byte 0 is `FF` (face buttons 0 to 3 and the d-pad's four bits, which `has_dpad` turns on); byte 1 is `0F` (left and right stick clicks and both bumpers, bits 8 to 11); byte 2 is `07`, bits 16, 17 and 18, which are **Start, Select and Mode**, the three buttons in the middle of the pad. No Share, no paddles.

</details>

### Big Task: a second opinion

Write a test that builds the payload for **any** config and checks the *rules* instead of one fixed answer: bytes 18 to 23 are the serial, byte 4 is the physical type, byte 5's low five bits are `1F`. A fixed example catches a particular mistake, and a rule catches the whole family of them. Then add one more: change one button in the config, and check that **exactly one bit** of the payload changed.

## The chapter in brief

- A game reads **bits at fixed positions**. A table of which bit is which is the whole contract.
- Keep the byte building as **plain functions from data to bytes**, so they can be tested to the last bit.
- **Work the expected bytes out by hand** and write them in the test before you write the code.
- Clamp before you cast. `as` wraps without telling you.
- One byte, `(style << 5) | 0x1F`, is what makes a game draw Xbox letters.

**Next:** [Chapter 4](./04-listening-to-a-real-gamepad.md). The bytes are ready. Time to plug the pad in and watch it speak.
