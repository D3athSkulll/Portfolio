---
title: "4. Listening to a Real Gamepad"
---


Five chapters in, and the program has not once met a gamepad. That ends here. By the bottom of this page you will have pressed buttons on a real pad and seen the numbers arrive in your terminal, and you will have used them to write the config for your own pad.

I did all of this on the pad I have: a **Kreo** one that the kernel sees as an **Xbox 360 controller** (vendor `045e`, product `028e`). That matters in a useful way. It means the config in this post is an *Xbox-style* config, and that is also the thing we are going to present to games: a pad that says "I am an Xbox pad". If yours is a different brand, the same steps will make a config for it.

## How the kernel shows a pad

Every input device on Linux gets a file in `/dev/input`. Read the file and you get a stream of **events**, each a fixed 24 byte record:

![One evdev event, byte by byte](./images/event-record.svg)

A timestamp (16 bytes, we ignore it), then three numbers: a **type** (1 is a key, 2 is relative movement like a mouse, 3 is an absolute axis like a stick), a **code** (which key, which axis), and a **value** (1 for pressed and 0 for released, or the position of the axis).

Your pad's file has a stable name under `/dev/input/by-id/`. The numbered `eventN` files change from one boot to the next; the by-id name does not. Find yours:

```bash
ls /dev/input/by-id/
```

and pick the one ending in `-event-joystick`.

## Step 5: the plan

> **Commit 05: Listening To A Real Gamepad.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/171116de407f8b9781145faed71ecad3b79be509).

**Assignment.** Create `src/evdev.rs` with:

1. `InputEvent { kind, code, value }` and a function that picks events out of a byte buffer.
2. `EvdevDevice::open(path, grab, nonblocking)`. Optionally *grabs* the device (later: so the desktop stops seeing it).
3. `abs_range(axis_code)`, which asks the device what range an axis has.
4. A `watch` command in `main.rs` that prints every event.

Two of those need `unsafe`, and that deserves a straight word. `ioctl` is the C function that means "ask the device driver something". There is no safe wrapper in the standard library, and I decided not to add a crate for two calls. The rule I follow, and would like you to follow: **keep each `unsafe` block tiny, and write above it why it is fine.**

### Test first: picking events out of bytes

This part needs no device, so it is a test, written before the function:

```rust src/evdev.rs
#[test]
fn events_are_picked_out_of_a_buffer() {
    let mut bytes = vec![0u8; EVENT_SIZE * 2];
    // The first event: a key, code 0x130, pressed.
    bytes[TIMESTAMP_SIZE..TIMESTAMP_SIZE + 2].copy_from_slice(&EV_KEY.to_ne_bytes());
    bytes[TIMESTAMP_SIZE + 2..TIMESTAMP_SIZE + 4].copy_from_slice(&0x130u16.to_ne_bytes());
    bytes[TIMESTAMP_SIZE + 4..TIMESTAMP_SIZE + 8].copy_from_slice(&1i32.to_ne_bytes());
    // The second event: an ABS axis, code 1, at -5.
    let at = EVENT_SIZE + TIMESTAMP_SIZE;
    bytes[at..at + 2].copy_from_slice(&EV_ABS.to_ne_bytes());
    bytes[at + 2..at + 4].copy_from_slice(&1u16.to_ne_bytes());
    bytes[at + 4..at + 8].copy_from_slice(&(-5i32).to_ne_bytes());

    let events: Vec<_> = InputEvent::parse_all(&bytes).collect();
    assert_eq!(events, [
        InputEvent { kind: EV_KEY, code: 0x130, value: 1 },
        InputEvent { kind: EV_ABS, code: 1, value: -5 },
    ]);
}
```

**Hints.** The size of the timestamp is `size_of::<libc::timeval>()` (16 on a 64 bit machine, 8 on a 32 bit one, which is why you do not write 16). `bytes.chunks_exact(EVENT_SIZE)` hands you one record at a time and silently drops a partial one at the end, which is exactly what you want. Read integers with `from_ne_bytes` (native endian), because the kernel is talking to the same machine.

<details>
<summary>Solution</summary>

```rust src/evdev.rs
const TIMESTAMP_SIZE: usize = size_of::<libc::timeval>();
const EVENT_SIZE: usize = TIMESTAMP_SIZE + 2 + 2 + 4;

impl InputEvent {
    pub fn parse_all(bytes: &[u8]) -> impl Iterator<Item = InputEvent> + '_ {
        bytes.chunks_exact(EVENT_SIZE).map(|raw| {
            let fields = &raw[TIMESTAMP_SIZE..];
            InputEvent {
                kind: u16::from_ne_bytes([fields[0], fields[1]]),
                code: u16::from_ne_bytes([fields[2], fields[3]]),
                value: i32::from_ne_bytes([fields[4], fields[5], fields[6], fields[7]]),
            }
        })
    }
}
```

</details>

### The one test that guards the unsafe part

The `ioctl` calls need a **request number**. In C a macro builds it: `EVIOCGRAB`, `EVIOCGABS(axis)`. We have no macros, but we have a `const fn`, which can do the same arithmetic at compile time. The number packs four fields: direction (read or write), a size, a "type" letter (`'E'` for evdev) and a command number.

```rust src/evdev.rs
const fn ioctl_number(direction: u32, number: u32, size: usize) -> libc::Ioctl {
    const SIZE_SHIFT: u32 = 16;
    const TYPE_SHIFT: u32 = 8;
    const DIR_SHIFT: u32 = 30;
    ((direction << DIR_SHIFT) | ((size as u32) << SIZE_SHIFT) | (('E' as u32) << TYPE_SHIFT) | number) as libc::Ioctl
}
```

If you get a field wrong, nothing crashes. You ask the kernel a different question than you meant to, and get a confusing answer or none. So pin the arithmetic to the numbers the C macros produce (I got these from a tiny C program and from the kernel headers; they are for a 64 bit machine):

```rust src/evdev.rs
#[test]
fn ioctl_numbers_match_the_kernel_headers() {
    assert_eq!(EVIOCGRAB as u64, 0x4004_4590);
    assert_eq!(eviocgabs(0) as u64, 0x8018_4540);
    assert_eq!(eviocgabs(0x10) as u64, 0x8018_4550);
}
```

My first version of this test had `0x4004_5490` in it, with two digits swapped, and the *test* was the thing that was wrong. It is worth saying out loud: a test is code too, and when it fails, check both sides.

## Look: the pad speaks

Add the `watch` command. It opens the device, reads in a loop, and prints every event except the type 0 "that is all for now" marker. Then run it **on your pad** and press things:

```bash
cargo run -- watch /dev/input/by-id/<your pad>-event-joystick
```

![Pressing and releasing buttons on the Kreo pad, seen from the terminal](./images/term-watch.png)

That is real output from my pad, in the order I did things. A little stick wobble first (axes 3 and 4 are the *right* stick, 0 and 1 the left; the left stick reading -710 is me pushing it up a bit). Then four buttons, each pressed and released: `0x133`, `0x131`, `0x130`, `0x134`.

Nothing here says "A" or "X". It says numbers. To turn numbers into a config we need to know what each means, and the header from chapter 2 tells us:

| code | kernel name | where it is on the pad |
|---|---|---|
| 0x130 | BTN_SOUTH | bottom face button (**A** on an Xbox pad) |
| 0x131 | BTN_EAST | right face button (**B**) |
| 0x133 | BTN_NORTH | the kernel calls this north |
| 0x134 | BTN_WEST | the kernel calls this west |

Look carefully at the last two. I pressed X and Y and got *north* and *west*. We will come back to this in [chapter 7](./07-a-window-to-watch-it.md), because I did not notice it either until a person looked at a window and said "those are swapped". Keep it in the back of your mind.

### Task: map your own pad

Using `watch`, press every button and move every stick and trigger on **your** pad. Write down the codes. Then fill in `configs/<yours>.json`. For the Kreo / Xbox-style pad, mine reads:

- the left stick is `ABS_X` and `ABS_Y`; the right stick is **`ABS_RX` and `ABS_RY`** (codes 3 and 4);
- the triggers are **`ABS_Z` and `ABS_RZ`** (codes 2 and 5), not `ABS_BRAKE` and `ABS_GAS` as on some pads;
- the d-pad is the hat, `ABS_HAT0X` and `ABS_HAT0Y`;
- the buttons you pressed above, plus `BTN_TL`, `BTN_TR` (bumpers), `BTN_SELECT`, `BTN_START`, `BTN_MODE` (the big middle button) and `BTN_THUMBL` / `BTN_THUMBR` (the stick clicks).

Then add a test, so the config cannot rot:

```rust src/config.rs
#[test]
fn the_xbox_style_config_has_no_gyro() {
    let config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
    assert_eq!(config.physical_type, PhysicalType::Xbox360);
    let enabled = config.derive_features();
    assert!(enabled.has_dpad);
    assert!(!enabled.features.contains(&Feature::Gyroscope));
    assert!(enabled.features.contains(&Feature::RightTrigger));
}
```

<details>
<summary>Solution: the finished file and what each part is for</summary>

It is `configs/xbox-style.json` in the repository. It sets `"physical_type": "xbox_360"` and `"face_style": "xbox"`, so a game draws Xbox buttons, a `gyro_max` of 2000 that nobody uses (the pad has no gyro, and chapter 2 made sure it does not claim one), and one `input` with all the keys and axes above. The one thing to take from it for a different pad: every `source` path is *yours*, and the key list should include only buttons that really exist. A button that is in the config and not on the pad is harmless. A button on the pad and not in the config is simply dead.

</details>

### Big Task: do two pads at once

The `inputs` list in the config is a *list* for a reason. If you have a second device, a keyboard or a mouse, add it as another entry, mapping a few keys to buttons (`KEY_SPACE` → `south`, say), and a mouse's `REL_X` to `yaw_diff` with a range, as `configs/gamesir.json` does. Nothing reads it yet, but the config must still parse, and `watch` will tell you the codes. Chapter 5 is where they start working together.

### Try it

```bash
cargo test
cargo run -- watch /dev/input/by-id/<your pad>-event-joystick
```

27 tests pass. If `watch` says *cannot open … (is it plugged in, and are you allowed to read it?)*, then your user is not in the `input` group on this machine. Add yourself (`sudo usermod -aG input $USER`, then log in again) or use the udev rule from chapter 6.

Commit as `05 Listening To A Real Gamepad`.


### Halfway: in brief

- Linux gives each device a file, and the file gives you 24 byte **events**: type, code, value.
- Use `/dev/input/by-id/` names. `eventN` numbers move around.
- Keep `unsafe` to a few lines and say why they are safe. Pin the arithmetic that builds ioctl numbers with a test.
- A `watch` command is how you write a config: **look first, then type**.
- Face buttons are named by *place*. What a pad calls X, the kernel may not.

---

## From events to button presses

We now have three things that have never met: a pad that speaks in events (the first half of this chapter), a memory that holds the controller's state (chapter 2), and a function that turns that state into bytes (chapter 3). This chapter is the glue, and at the end of it, pressing a button on your pad changes a byte in a report. It is the first time the project does what its name says.

### Step 6: one device, and the rules for it

> **Commit 06: Turning Events Into Button Presses.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/ed68256daa18507b0c35679c6ae950017e92872d).

**Assignment.** Make `src/input_device.rs`. It has to answer two different questions, and the main design decision is to keep them in two different types:

1. *What does this event mean?* A lookup: "code 0x130 is the south button; ABS_X is the left stick, stretched from this range to ours."
2. *How do I read events from this file?* Opening, reading, noticing that it vanished.

The first has no reason to touch the system, so make it a struct, `Mapping`, that you can test with **made-up events**. The second, `InputDevice`, wraps an open file and a `Mapping`. All the cleverness goes in the one that is easy to test.

#### The shape of Mapping

Three tables, because (remember chapter 2) `ABS_X` and `REL_X` are both 0:

```rust src/input_device.rs
pub struct Mapping {
    keys: HashMap<u16, Button>,
    abs_axes: HashMap<u16, (Axis, AxisRange)>,
    rel_axes: HashMap<u16, (Axis, AxisRange)>,
}
```

and one method that does the real work, turning an `InputEvent` into an `Option<Action>`:

```rust src/input_device.rs
pub fn translate(&self, event: InputEvent) -> Option<Action>
```

`None` means "I do not care about this one". Pads send plenty of things a given config ignores, and ignoring them must be silent and free.

An `Action` is what chapter 2 defined: a button going down or up, or an axis getting a value, already in **our** scale. So `translate` is where the stretching function is finally used.

#### Tests first

These are the six I wrote, and I would like you to write at least the first four before the code. Notice that none of them needs a gamepad.

```rust src/input_device.rs
fn mapping_for(config_json: &str, input: usize) -> Mapping {
    let config = Config::parse(config_json).unwrap();
    // A closure stands in for the device. "Ask the pad for its range" gets 0..255.
    Mapping::new(&config.inputs[input], |_| Ok(AxisRange::new(0, 255))).unwrap()
}

#[test]
fn keys_press_and_release_buttons() {
    let mapping = mapping_for(GAMESIR, 0);
    let south = 0x130; // BTN_SOUTH
    assert_eq!(
        mapping.translate(event(EV_KEY, south, 1)),
        Some(Action::Digital { button: Button::South, dir: Dir::Down })
    );
    assert_eq!(
        mapping.translate(event(EV_KEY, south, 0)),
        Some(Action::Digital { button: Button::South, dir: Dir::Up })
    );
}
```

The others: `unmapped_things_are_ignored`; `a_trigger_is_stretched_to_our_scale` (a 255 from a 0..255 trigger must come out as 32767); `a_mouse_moving_right_turns_the_gyro`; `the_same_code_means_different_things_for_abs_and_rel`; and `the_range_is_only_asked_for_when_the_config_is_silent`.

That last one is worth a moment. A trigger has a range the device can tell us (the `abs_range` ioctl from earlier in this chapter), but a config may state one explicitly (the mouse in the GameSir config says `1023` to `-1023`). The device should only be asked when the config says nothing, and the test counts the questions with a closure. The closure is the reason `Mapping::new` takes a *function* for "ask the device" instead of a device.

<details>
<summary>Hint: why a closure and not the device</summary>

Anything you pass as `impl FnMut(u16) -> io::Result<AxisRange>` can be a real call in production (`|code| device.abs_range(code)`) and a one-liner in a test (`|_| Ok(AxisRange::new(0, 255))`). That is the whole trick for testing code that would otherwise need hardware. Pass the *capability*, not the thing that has it.

</details>

<details>
<summary>Solution: translate</summary>

```rust src/input_device.rs
pub fn translate(&self, event: InputEvent) -> Option<Action> {
    match event.kind {
        EV_KEY => {
            let button = *self.keys.get(&event.code)?;
            // 1 is pressed, 0 is released and 2 is a keyboard repeating
            // itself while held, which still means "down".
            let dir = if event.value != 0 { Dir::Down } else { Dir::Up };
            Some(Action::Digital { button, dir })
        }
        EV_ABS => Self::stretch(self.abs_axes.get(&event.code)?, event.value),
        EV_REL => Self::stretch(self.rel_axes.get(&event.code)?, event.value),
        _ => None,
    }
}

fn stretch(&(axis, source): &(Axis, AxisRange), value: i32) -> Option<Action> {
    let value = AxisRange::remap(value, source, axis.canonical_range());
    Some(Action::Analog { axis, value })
}
```

The `?` on `self.keys.get(...)` is doing the "ignore what I do not know" work: no entry in the table means `None`, and the function returns it right there.

</details>

#### The device half

`InputDevice::open(config)` opens the file *with the grab on*, builds the mapping (asking the real device for ranges), and `poll(&mut state)` reads whatever is waiting, translates, and feeds the `ControllerState`. It returns `Idle` when there is nothing left to read and `Gone` when the device has vanished. The device is opened non-blocking, so `poll` never waits: a read that would block comes back as an `io::ErrorKind::WouldBlock` error, which here means "nothing yet" and not "something broke."

> **Warning: the grab.** Once the program runs with the grab on, **your desktop stops seeing that pad**. That is what we want (a game must not see the real pad *and* the virtual one), and it is also why pressing A now does nothing in the window you were using. When the program ends, the grab goes with it. If something ever seems stuck, quit the program.

### Look: the first end to end test, with a real pad

Nothing in the program waits for events properly yet. For this step the main loop is a temporary hack and I say so in the commit: poll every five milliseconds and print the 64 byte report whenever it changes.

```bash
cargo run -- configs/xbox-style.json
```

Now hold the **A** button. The line printed changes: the array is 64 numbers, and the fourth one (index 3, the first button byte) goes from `0` to `1`. Let go: back to `0`. Press **B**: index 3 shows `2`. Press the d-pad's left: `64` (bit 6). Pull the left trigger all the way: the two numbers at index 15 and 16 stop being `1, 128` and become `255, 127` (that is -32767 and 32767 in two little endian bytes: the resting trigger is `01 80` and the pulled one is `FF 7F`).

That is the whole point of chapter 3's hand-worked tests: when I did this on the Kreo pad, every one of those numbers was what I had written on paper before I wrote any code, and so I had no reason to doubt them. When they match, there is nothing left to debug.

#### Task: predict, then press

Without running anything, write down what you expect the **first button byte** (index 3) to be when you hold: (a) A and B together; (b) the d-pad's up and right; (c) the left stick pushed fully right. Then check on your pad.

<details>
<summary>Solution</summary>

(a) A is bit 0 and B is bit 1: `0b11` = **3**. (b) Up is bit 4 and right is bit 7: 16 + 128 = **144**. (c) **0**, because the stick is an axis and lives at indices 7 and 8. It becomes `FF 7F`, which prints as `255, 127`.

</details>

#### Big Task: an axis that lies

Add a config option, `"deadzone": 3000`, per axis entry. Any stick value with an absolute size below it should read as exactly 0. Where does it belong, in `translate`, in `build_input_report`, or in the state? Write the failing test **first**, and then argue for your choice in the commit message. (My answer: in `translate`, because the state and the report should never have to know that a pad is noisy.)

#### Try it

```bash
cargo test
cargo run -- configs/xbox-style.json
```

33 tests pass. If the program says `skipping ...: cannot open`, your pad path in the config is wrong, so run `ls /dev/input/by-id/` and fix `source`.

Commit as `06 Turning Events Into Button Presses`.


### The chapter in brief

- Split the **rules** from the **device**. Rules take data and give data, so tests can feed them anything.
- Give a function the *capability* it needs (a closure that asks for a range), not the hardware that has it.
- `None` for "not my business" lets `?` do the ignoring.
- A grab hides a device from everything else, which is the point. And a reason to stop and check before blaming your own code.

**Next:** [Chapter 5](./05-the-virtual-controller.md). Polling every five milliseconds works, and wastes the machine. We will replace it with a proper wait.
