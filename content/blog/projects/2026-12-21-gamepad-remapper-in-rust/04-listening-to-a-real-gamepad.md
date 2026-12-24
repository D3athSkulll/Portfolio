---
title: "4. Listening to a Real Gamepad: From Events to Button Presses"
---

Three chapters in, and the program has not once met a gamepad. That ends here. In the first half of this chapter you press buttons on a real pad and watch the numbers arrive in your terminal, then use them to write the config for your own pad. In the second half the program turns those numbers into the controller state from chapter 2, and a press on your pad changes a byte in the report from chapter 3. It is the first time the project does what its name says.

I did all of this on the pad I have: a **Kreo** that the kernel sees as an **Xbox 360 controller** (vendor `045e`, product `028e`). So the config in this post is an *Xbox-style* config, and that is also what we present to games: a pad that says "I am an Xbox pad". If yours is another brand, the same steps make a config for it.

## How the kernel shows a pad

Every input device on Linux gets a file in `/dev/input`. Read the file and you get a stream of **events**, each a fixed 24 byte record (the picture is in chapter 1): a timestamp we ignore, then a **type** (1 is a key, 2 is relative movement like a mouse, 3 is an absolute axis like a stick), a **code** (which key, which axis) and a **value** (1 for pressed, 0 for released, or the position of an axis).

Your pad has a stable name under `/dev/input/by-id/`. The numbered `eventN` files change from one boot to the next, the by-id name does not. You found yours in chapter 1.

### Reading a device file

Opening `/dev/input/event8` and calling `read` on it works like reading any file, with three differences you need to know before you write the reader:

- **You always get whole records.** Ask for 480 bytes and you get 0, 24, 48, … up to 480, never 30. Ask for less than 24 and the kernel refuses with `EINVAL`. So the reader can cut the buffer into 24 byte pieces and never has a half record left over.
- **Events come in bundles.** Push a stick diagonally and the pad changes two axes at once. The kernel sends `ABS_X`, then `ABS_Y`, then a record of type 0 (`EV_SYN`, code `SYN_REPORT`) that means "that was one moment, act on it now". Our program does not need the bundles: it updates its state per event, and sends a report on its own clock. So the `watch` command skips the type 0 records to keep its output readable.
- **A read waits.** If nothing has happened, `read` sleeps until something does. That is fine for `watch`, which has nothing else to do. It is not fine for the remapper, which reads several devices. The second half of this chapter deals with that.

### ioctl: asking the driver a question

`read` gives us events. Two other things we need are not events at all. They are *questions* for the driver: "may I have this device to myself?" and "what range does this axis use?". Linux has one system call for every device-specific question, `ioctl`:

```c /usr/include/sys/ioctl.h
extern int ioctl (int __fd, unsigned long int __request, ...) __THROW;
```

The file says *which* driver, the request number says *which question*, and the `...` is an optional argument: a number, or a pointer to a struct the driver will read or fill in. The evdev header defines the two questions we ask:

```c /usr/include/linux/input.h
#define EVIOCGABS(abs)		_IOR('E', 0x40 + (abs), struct input_absinfo)	/* get abs value/limits */
#define EVIOCGRAB		_IOW('E', 0x90, int)			/* Grab/Release device */
```

`_IOR` and `_IOW` are macros that pack four fields into one 32 bit number. Every Linux ioctl number is laid out the same way:

```text
 bit  31 30 | 29 ........... 16 | 15 ......... 8 | 7 .......... 0
     direction|       size       |  letter ('E')  |     number
       2 bits |     14 bits      |     8 bits     |     8 bits
```

- **direction**: 1 means we hand the driver data (`_IOW`), 2 means the driver fills in our struct (`_IOR`).
- **size**: how many bytes the argument is, so the kernel knows how much to copy.
- **letter**: which family of drivers. `'E'` is evdev, and `'U'` (chapter 6) is uinput.
- **number**: which question in that family.

Rust has no C macros, but a `const fn` can do the same arithmetic at compile time. This little program builds the two numbers and takes them apart again. Run it with `rustc --edition 2021 ioctl_bits.rs && ./ioctl_bits`:

```rust ioctl_bits.rs
// The four fields of an ioctl request number, as <asm-generic/ioctl.h> lays them out.
const fn request(direction: u32, letter: char, number: u32, size: u32) -> u32 {
    (direction << 30) | (size << 16) | ((letter as u32) << 8) | number
}

fn explain(name: &str, n: u32) {
    let direction = match n >> 30 {
        0 => "none",
        1 => "write (we hand the driver data)",
        2 => "read (the driver fills our struct)",
        _ => "both",
    };
    println!("{name:<14} = {n:#010x}");
    println!("  direction  {direction}");
    println!("  size       {} bytes", (n >> 16) & 0x3fff);
    println!("  letter     '{}'", ((n >> 8) & 0xff) as u8 as char);
    println!("  number     {:#04x}", n & 0xff);
}

fn main() {
    const WRITE: u32 = 1;
    const READ: u32 = 2;
    // EVIOCGRAB is _IOW('E', 0x90, int): an int is 4 bytes.
    explain("EVIOCGRAB", request(WRITE, 'E', 0x90, 4));
    // EVIOCGABS(ABS_X) is _IOR('E', 0x40 + 0, struct input_absinfo): six 32 bit fields, 24 bytes.
    explain("EVIOCGABS(0)", request(READ, 'E', 0x40, 24));
}
```

```text
EVIOCGRAB      = 0x40044590
  direction  write (we hand the driver data)
  size       4 bytes
  letter     'E'
  number     0x90
EVIOCGABS(0)   = 0x80184540
  direction  read (the driver fills our struct)
  size       24 bytes
  letter     'E'
  number     0x40
```

Now you can read a hex ioctl number at a glance: `0x4004_4590` is "write, 4 bytes, `E`, 0x90". If you get a field wrong, nothing crashes. You ask the kernel a different question than you meant to, and get a confusing answer or `ENOTTY` ("this driver has no such question"). That is why one of the tests below pins the arithmetic to the numbers the C macros produce.

### What the two questions do

**`EVIOCGRAB` with the argument 1** makes our open file the *only* reader of the device. Without it, everybody who has the pad open still gets its events, and that includes your desktop and the game. The game would then see **two** pads: the real one, and our virtual one a millisecond later with the buttons moved around. Every remap would arrive twice, once right and once wrong. With the grab on, the real pad goes quiet for everyone else, and only the virtual pad speaks. The kernel lets go of the grab when our file is closed, so a crash cannot leave your pad dead.

**`EVIOCGABS(code)`** asks about one axis and fills in this struct:

```c /usr/include/linux/input.h
struct input_absinfo {
	__s32 value;
	__s32 minimum;
	__s32 maximum;
	__s32 fuzz;
	__s32 flat;
	__s32 resolution;
};
```

We need `minimum` and `maximum`, the "source range" that chapter 2's stretching function wants. `flat` is the driver's idea of a dead zone in the middle and `fuzz` is how much noise it filters out. We leave both alone. The `libc` crate already has this struct as `libc::input_absinfo`, so `size_of::<libc::input_absinfo>()` gives the 24 the request number needs.

### unsafe, kept small

`libc::ioctl` is `unsafe`. The compiler cannot check that the number we pass and the pointer we pass agree: if we said "24 bytes" and handed it a pointer to 4, the kernel would write 20 bytes over whatever came next. I decided against a crate for two calls. The rule I follow, and would like you to follow: **keep each `unsafe` block to the one call, and write above it why it is fine** ("EVIOCGRAB takes a plain integer, so no memory is shared"). When something goes wrong later, those comments tell you which promise to check.

## Listen to the pad

### Assignment 5: Listening To A Real Gamepad

Here is the assignment:

- Create `src/evdev.rs` with the constants `EV_KEY` (1), `EV_REL` (2) and `EV_ABS` (3), and `struct InputEvent { kind, code, value }`.
- Add `InputEvent::parse_all(bytes) -> impl Iterator<Item = InputEvent>` that picks events out of a byte buffer. The timestamp is `size_of::<libc::timeval>()` bytes, so the record size is that plus 8. Read the integers with `from_ne_bytes`.
- Build the ioctl numbers with a `const fn ioctl_number(direction, number, size)`, and define `EVIOCGRAB` and `eviocgabs(axis_code)` from it.
- Add `EvdevDevice::open(path, grab, nonblocking)`. The error for a failed open must say `cannot open <path> (is it plugged in, and are you allowed to read it?)`.
- Add `EvdevDevice::abs_range(axis_code)` that asks the device for an axis's range, and `read_raw(buffer)`.
- Add a `watch <device>` command to `main` that prints one line per event, `type 3 code 0x000 value 6`, and skips the type 0 "that is all for now" marker.
- Run it on your pad. Press every button and move every stick and trigger, and write the codes down.
- Write `configs/xbox-style.json` for your pad from what you saw, and a test that it loads.
- Hint: `bytes.chunks_exact(EVENT_SIZE)` hands you one record at a time and silently drops a partial one at the end, which is what you want.

The first test needs no device. It builds two events by hand and checks that they come back:

```rust src/evdev.rs
    /// Two events written by hand into a buffer come back out with the right type,
    /// code and value.
    #[test]
    fn events_are_picked_out_of_a_buffer() {
        let mut bytes = vec![0u8; EVENT_SIZE * 2];
        bytes[TIMESTAMP_SIZE..TIMESTAMP_SIZE + 2].copy_from_slice(&EV_KEY.to_ne_bytes());
        bytes[TIMESTAMP_SIZE + 2..TIMESTAMP_SIZE + 4].copy_from_slice(&0x130u16.to_ne_bytes());
        bytes[TIMESTAMP_SIZE + 4..TIMESTAMP_SIZE + 8].copy_from_slice(&1i32.to_ne_bytes());
        let at = EVENT_SIZE + TIMESTAMP_SIZE;
        bytes[at..at + 2].copy_from_slice(&EV_ABS.to_ne_bytes());
        bytes[at + 2..at + 4].copy_from_slice(&1u16.to_ne_bytes());
        bytes[at + 4..at + 8].copy_from_slice(&(-5i32).to_ne_bytes());

        let events: Vec<_> = InputEvent::parse_all(&bytes).collect();
        assert_eq!(
            events,
            [
                InputEvent { kind: EV_KEY, code: 0x130, value: 1 },
                InputEvent { kind: EV_ABS, code: 1, value: -5 },
            ]
        );
    }
```

The second guards the unsafe part. The expected numbers come from the C macros on a 64 bit machine:

```rust src/evdev.rs
    /// The numbers the kernel's C macros EVIOCGRAB and EVIOCGABS give, so a slip in
    /// ioctl_number shows up here and not as a strange ioctl error.
    #[test]
    fn ioctl_numbers_match_the_kernel_headers() {
        assert_eq!(EVIOCGRAB as u64, 0x4004_4590);
        assert_eq!(eviocgabs(0) as u64, 0x8018_4540);
        assert_eq!(eviocgabs(0x10) as u64, 0x8018_4550);
    }
```

My first version of that test had `0x4004_5490` in it, two digits swapped, and the *test* was what was wrong. A test is code too, and when it fails you check both sides.

### Check your work

```bash
cargo test
cargo run -- watch /dev/input/by-id/<your pad>-event-joystick
```

27 tests pass. Then press things on the pad:

![Pressing and releasing buttons on the Kreo pad, seen from the terminal](./images/term-watch.png)

*Real output from my pad, in the order I did things.*

![The same session as a short recording: stick wobble, then four buttons pressed and released](./images/gp-watch.gif)

*The same lines again, replayed in the order they arrived.*

A little stick wobble first (axes 3 and 4 are the *right* stick, 0 and 1 the left; axis 1 reading -710 is me pushing the left stick up a bit). Then four buttons, each pressed and released: `0x133`, `0x131`, `0x130`, `0x134`. If `watch` says *cannot open … (is it plugged in, and are you allowed to read it?)*, your user cannot read the file: add yourself to the `input` group (`sudo usermod -aG input $USER`, then log in again) or use the udev rule in chapter 6.

Nothing in that output says "A" or "X". To turn numbers into a config we need to know what each means, and the header from chapter 2 tells us:

| code | kernel name | where it is on the pad |
|---|---|---|
| 0x130 | `BTN_SOUTH` | bottom face button (**A** on an Xbox pad) |
| 0x131 | `BTN_EAST` | right face button (**B**) |
| 0x133 | `BTN_NORTH` | the kernel calls this north |
| 0x134 | `BTN_WEST` | the kernel calls this west |

Look carefully at the last two. I pressed X and Y and got *north* and *west*. We come back to this in [chapter 7](./07-a-window-to-watch-it.md), because I did not notice it either until a person looked at a window and said "those are swapped". Keep it in the back of your mind.

Now write your config. Mine, for the Kreo pad, uses `ABS_X` and `ABS_Y` for the left stick, **`ABS_RX` and `ABS_RY`** (codes 3 and 4) for the right, **`ABS_Z` and `ABS_RZ`** (2 and 5) for the triggers, not `ABS_BRAKE` and `ABS_GAS` as some pads do, and the hat `ABS_HAT0X` and `ABS_HAT0Y` for the d-pad. Here is the test that keeps it honest:

```rust src/config.rs
    /// The Xbox-style config: a d-pad and triggers, no gyro, and the Kreo pad's axis
    /// codes (right stick on ABS_RX, left trigger on ABS_Z).
    #[test]
    fn the_xbox_style_config_has_no_gyro() {
        let config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
        assert_eq!(config.physical_type, PhysicalType::Xbox360);
        let enabled = config.derive_features();
        assert!(enabled.has_dpad);
        assert!(!enabled.features.contains(&Feature::Gyroscope));
        assert!(enabled.features.contains(&Feature::RightTrigger));
        let axes = &config.inputs[0].axes;
        assert_eq!(axes[2].code, 3);
        assert_eq!(axes[4].code, 2);
    }
```

Commit it as `05 Listening To A Real Gamepad`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/7ed4ba57dddd80e7af09ec8c8f3ff5d1a4959e10">Code review: 05 Listening To A Real Gamepad</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/7ed4ba57dddd80e7af09ec8c8f3ff5d1a4959e10.patch">Patch for step 5</a>
</div>

### Code review

`parse_all` is the whole decoder. Everything between the timestamp and the end of the record is three integers:

```rust src/evdev.rs
impl InputEvent {
    /// Split a buffer of raw bytes into events. chunks_exact only hands over whole
    /// records, so a partial record at the end is dropped instead of being misread.
    pub fn parse_all(bytes: &[u8]) -> impl Iterator<Item = InputEvent> + '_ {
        bytes.chunks_exact(EVENT_SIZE).map(|raw| {
            // Skip the timestamp. The fields are in the machine's own byte order, so
            // from_ne_bytes.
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

The ioctl numbers are built once, from the four fields:

```rust src/evdev.rs
/// Build an ioctl request number the way the kernel's _IOC macro does: direction in
/// the top two bits, the size of the argument, the type letter ('E' for evdev) and the
/// number. libc does not export the EVIOC macros, so we compute them here, at compile time.
const fn ioctl_number(direction: u32, number: u32, size: usize) -> libc::Ioctl {
    const SIZE_SHIFT: u32 = 16;
    const TYPE_SHIFT: u32 = 8;
    const DIR_SHIFT: u32 = 30;
    ((direction << DIR_SHIFT) | ((size as u32) << SIZE_SHIFT) | (('E' as u32) << TYPE_SHIFT) | number) as libc::Ioctl
}
```

And `open` is where the grab happens. Note the comment on the unsafe block, which says *why* it is fine:

```rust src/evdev.rs
impl EvdevDevice {
    /// Open a device by path. The error names the path and the two usual reasons it
    /// fails.
    pub fn open(path: impl AsRef<Path>, grab: bool, nonblocking: bool) -> Result<EvdevDevice> {
        let path = path.as_ref();
        let mut options = OpenOptions::new();
        options.read(true);
        if nonblocking {
            // Non-blocking: reading a quiet device returns WouldBlock at once
            // instead of waiting, so one idle pad cannot stop the whole program.
            options.custom_flags(libc::O_NONBLOCK);
        }
        let file = options
            .open(path)
            .with_context(|| format!("cannot open {} (is it plugged in, and are you allowed to read it?)", path.display()))?;
        let device = EvdevDevice { file };

        // Take the device for ourselves (see EVIOCGRAB).
        if grab {
            // SAFETY: the file descriptor is open for as long as `device` lives, and
            // EVIOCGRAB takes a plain int by value.
            let result = unsafe { libc::ioctl(device.fd(), EVIOCGRAB, 1 as libc::c_int) };
            if result < 0 {
                return Err(io::Error::last_os_error())
                    .with_context(|| format!("cannot grab {}", path.display()));
            }
        }
        Ok(device)
    }

    /// The raw file descriptor, for ioctl and for epoll.
    pub fn fd(&self) -> RawFd {
        self.file.as_raw_fd()
    }

    /// The range the device reports for one absolute axis, for configs that do not
    /// give one.
    pub fn abs_range(&self, axis_code: u16) -> io::Result<AxisRange> {
        // SAFETY: input_absinfo is six plain integers, and all zeros is a valid
        // value for it.
        let mut info: libc::input_absinfo = unsafe { std::mem::zeroed() };
        // SAFETY: the request number carries the size of input_absinfo, and `info`
        // is exactly that type, so the kernel writes only into memory we own.
        let result = unsafe { libc::ioctl(self.fd(), eviocgabs(axis_code), &mut info as *mut libc::input_absinfo) };
        if result < 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(AxisRange::new(info.minimum, info.maximum))
    }

    /// Read as many whole events as fit into `buffer`. Turning them into InputEvents
    /// is parse_all's job.
    pub fn read_raw(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.file.read(buffer)
    }
}
```

### Task: map your own pad

Using `watch`, press every button on **your** pad and move every stick and trigger. Write the codes down, then fill in `configs/<yours>.json`. Only list buttons that exist: a button that is in the config and not on the pad is harmless, but a button on the pad and not in the config is dead.

<details>
<summary>Solution</summary>

The finished file for the Kreo is `configs/xbox-style.json` in the repository. It sets `"physical_type": "xbox_360"` and `"face_style": "xbox"`, a `gyro_max` of 2000 that nobody uses (the pad has no gyro, and chapter 2 made sure it does not claim one), and one input with the eleven keys and eight axes above. The `source` path is *yours* for a different pad.

</details>

## From events to button presses

We now have three things that have never met: a pad that speaks in events, a memory that holds the controller's state (chapter 2), and a function that turns that state into bytes (chapter 3). This half is the glue.

### Two questions, two types

The module has to answer two different questions:

1. *What does this event mean?* A lookup: "code 0x130 is the south button; `ABS_X` is the left stick, stretched from this range to ours."
2. *How do I read events from this file?* Opening, reading, noticing that it vanished.

The first has no reason to touch the system, so make it a struct, `Mapping`, that you can test with **made-up events**. The second, `InputDevice`, wraps an open file and a `Mapping`. All the cleverness goes in the one that is easy to test.

`Mapping` has three tables, because `ABS_X` and `REL_X` are both 0, and one method, `translate(event) -> Option<Action>`. `None` means "not my business": pads send plenty a given config ignores, and ignoring must be silent and free. An `Action` is what chapter 2 defined, already in **our** scale, so `translate` is where the stretching function is used.

A trigger's range is something the device can tell us (the `abs_range` ioctl), but a config may also state one (the mouse in the GameSir config says `1023` to `-1023`). The device should be asked only when the config is silent. To make that testable, `Mapping::new` takes a *function* for "ask the device" instead of a device: in production it is `|code| device.abs_range(code)`, in a test it is `|_| Ok(AxisRange::new(0, 255))`. Pass the *capability*, not the thing that has it.

### Reading without waiting

The temporary loop in this step reads one device, then the next, then sleeps. That only works if a read *never waits*. A normal `read` on a quiet pad sleeps until you press something, and while it sleeps, the other devices go unread. The fix is a flag on the open file, `O_NONBLOCK`: "if there is nothing to read, don't wait, tell me so". Rust's `OpenOptions` takes it through `custom_flags(libc::O_NONBLOCK)`.

"Tell me so" means an error, and that surprises people the first time. The kernel answers `EAGAIN` ("try again later"), and Rust names it `io::ErrorKind::WouldBlock`. Here is a non-blocking read in plain `std`, with a socket pair standing in for the pad, so you can see all three answers a reader has to tell apart:

```rust src/main.rs
use std::io::{ErrorKind, Read, Write};
use std::os::unix::net::UnixStream;

fn main() -> std::io::Result<()> {
    // Two connected ends: what goes in one comes out of the other.
    let (mut writer, mut reader) = UnixStream::pair()?;
    reader.set_nonblocking(true)?;
    let mut buffer = [0u8; 16];

    // Nothing written yet. A blocking read would sleep here for ever.
    match reader.read(&mut buffer) {
        Err(e) if e.kind() == ErrorKind::WouldBlock => println!("1st read: nothing yet ({e})"),
        other => println!("1st read: {other:?}"),
    }

    writer.write_all(b"press")?;
    let n = reader.read(&mut buffer)?;
    println!("2nd read: {n} bytes, {:?}", std::str::from_utf8(&buffer[..n]).unwrap());

    drop(writer); // the other end goes away
    println!("3rd read: {:?}", reader.read(&mut buffer));
    Ok(())
}
```

```text
1st read: nothing yet (Resource temporarily unavailable (os error 11))
2nd read: 5 bytes, "press"
3rd read: Ok(0)
```

Those are the three answers `poll` has to sort out: **would block** means "nothing yet, come back later" (`Poll::Idle`), **some bytes** means "act on them, then read again", because more may be queued, and **the end** means the other side is gone. A socket says "gone" with `Ok(0)`. An unplugged input device says it with an error instead, `ENODEV` ("no such device"). So `poll` treats `Ok(0)` *and* any error other than `WouldBlock` as `Poll::Gone`. The one mistake to avoid is treating `WouldBlock` like the others. Then a quiet pad would count as unplugged the first time nobody touched it.

### Assignment 6: Turning Events Into Button Presses

Here is the assignment:

- Create `src/input_device.rs` with `Mapping`, built by `Mapping::new(&InputConfig, ask_range)`.
- `Mapping::translate(event) -> Option<Action>`: a key with a non-zero value is `Dir::Down` (the value 2 is a keyboard repeating, which still means down), a zero is `Dir::Up`; an `EV_ABS` or `EV_REL` code is stretched from its source range to the axis's canonical range; anything unmapped is `None`.
- Add `InputDevice::open(&InputConfig)`, which opens the device **with the grab on and non-blocking**, builds the mapping, and `poll(&mut ControllerState) -> Poll` which returns `Poll::Idle` when nothing is left to read and `Poll::Gone` when the device has vanished.
- For this step, make `main` open every device, poll them every 5 ms, and print the 64 byte report whenever it changes. This loop is temporary, and chapter 5 replaces it.
- Write at least the first four tests below before the code.
- Hint: a non-blocking read that would wait returns an `io::ErrorKind::WouldBlock` error. Here that means "nothing yet", not "something broke".

These are the tests. None of them needs a gamepad. The first one:

```rust src/input_device.rs
    /// A mapping for one input of a config, where every device range is 0..255.
    fn mapping_for(config_json: &str, input: usize) -> Mapping {
        let config = Config::parse(config_json).unwrap();
        Mapping::new(&config.inputs[input], |_| Ok(AxisRange::new(0, 255))).unwrap()
    }

    /// Shorthand for an InputEvent in the tests.
    fn event(kind: u16, code: u16, value: i32) -> InputEvent {
        InputEvent { kind, code, value }
    }

    /// 1 presses, 0 releases, 2 (auto-repeat) still counts as pressed.
    #[test]
    fn keys_press_and_release_buttons() {
        let mapping = mapping_for(GAMESIR, 0);
        let south = 0x130;
        assert_eq!(
            mapping.translate(event(EV_KEY, south, 1)),
            Some(Action::Digital { button: Button::South, dir: Dir::Down })
        );
        assert_eq!(
            mapping.translate(event(EV_KEY, south, 0)),
            Some(Action::Digital { button: Button::South, dir: Dir::Up })
        );
        assert_eq!(
            mapping.translate(event(EV_KEY, south, 2)),
            Some(Action::Digital { button: Button::South, dir: Dir::Down })
        );
    }
```

and the others, which check that unmapped things are ignored, that a trigger is stretched to our scale, that a mouse moving right turns the gyro, that the same code means different things for `ABS` and `REL`, and that the range is only asked for when the config is silent:

```rust src/input_device.rs
    /// An unknown key, an unmapped axis and the sync marker all give nothing.
    #[test]
    fn unmapped_things_are_ignored() {
        let mapping = mapping_for(GAMESIR, 0);
        assert_eq!(mapping.translate(event(EV_KEY, 0x999, 1)), None);
        assert_eq!(mapping.translate(event(EV_ABS, 0x2f, 5)), None);
        assert_eq!(mapping.translate(event(0, 0, 0)), None, "the sync marker");
    }

    /// A one-byte trigger at 255 and 0 lands on the top and bottom of our trigger
    /// scale.
    #[test]
    fn a_trigger_is_stretched_to_our_scale() {
        let mapping = mapping_for(GAMESIR, 0);
        let gas = 0x09;
        assert_eq!(
            mapping.translate(event(EV_ABS, gas, 255)),
            Some(Action::Analog { axis: Axis::Rt, value: 32767 })
        );
        assert_eq!(
            mapping.translate(event(EV_ABS, gas, 0)),
            Some(Action::Analog { axis: Axis::Rt, value: 0 })
        );
    }

    /// The mouse's backwards range makes a move to the right turn the gyro the other
    /// way, as the config asks.
    #[test]
    fn a_mouse_moving_right_turns_the_gyro() {
        let mapping = mapping_for(GAMESIR, 2);
        assert_eq!(
            mapping.translate(event(EV_REL, 0, 1023)),
            Some(Action::Analog { axis: Axis::YawDiff, value: -32767 })
        );
    }

    /// The mouse maps REL code 0, so an ABS event with code 0 must not be taken for
    /// it.
    #[test]
    fn the_same_code_means_different_things_for_abs_and_rel() {
        let mapping = mapping_for(GAMESIR, 2);
        assert_eq!(mapping.translate(event(EV_ABS, 0, 100)), None);
    }

    /// The mouse's axes carry their own range, so the device is never asked.
    #[test]
    fn the_range_is_only_asked_for_when_the_config_is_silent() {
        let config = Config::parse(GAMESIR).unwrap();
        let mut asked = Vec::new();
        Mapping::new(&config.inputs[2], |code| {
            asked.push(code);
            Ok(AxisRange::new(0, 1))
        })
        .unwrap();
        assert!(asked.is_empty(), "the mouse axes carry their own range");
    }
```

> **The grab.** Once the program runs with the grab on, **your desktop stops seeing that pad**. That is what we want (a game must not see the real pad *and* the virtual one), and it is also why pressing A now does nothing in the window you were using. When the program ends, the grab goes with it. If something ever seems stuck, quit the program.

### Check your work

```bash
cargo test
cargo run -- configs/xbox-style.json
```

33 tests pass. Now hold the **A** button. A line of 64 numbers is printed and the fourth one (index 3, the first button byte) goes from `0` to `1`. Let go and it returns to `0`. Press **B**: index 3 shows `2`. Press the d-pad's left: `64` (bit 6). Pull the left trigger all the way: the numbers at index 15 and 16 stop being `1, 128` and become `255, 127`. That is -32767 and 32767 in two little endian bytes: the resting trigger is `01 80`, the pulled one `FF 7F`.

When I did this on the Kreo pad, every one of those numbers was what I had worked out on paper in chapter 3, so I had no reason to doubt them. If the program says `skipping ...: cannot open`, your `source` path is wrong: run `ls /dev/input/by-id/` and fix it.

Commit it as `06 Turning Events Into Button Presses`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/6f72c3ce77bd976a922551ea76fe29b68f0f97df">Code review: 06 Turning Events Into Button Presses</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/6f72c3ce77bd976a922551ea76fe29b68f0f97df.patch">Patch for step 6</a>
</div>

### Code review

`translate` is the whole meaning of an event. The `?` on the table lookups does the "ignore what I do not know" work: no entry means `None`, returned on the spot.

```rust src/input_device.rs
impl Mapping {
    /// Build the tables for one device from its config entry. `ask_range` is how an
    /// absolute axis without a range in the config learns one: for a real device it asks
    /// the kernel, in a test it is a plain closure. Passing the question, not the device,
    /// keeps this testable.
    pub fn new(
        config: &InputConfig,
        mut ask_range: impl FnMut(u16) -> io::Result<AxisRange>,
    ) -> io::Result<Mapping> {
        let keys = config.keys.iter().map(|k| (k.code, k.button)).collect();

        let mut abs_axes = HashMap::new();
        let mut rel_axes = HashMap::new();
        for entry in &config.axes {
            // Where the axis's range comes from: the config if it gives one,
            // otherwise the device for an ABS axis. A REL axis (a mouse) has no range to
            // ask for, so it is taken as already on our scale.
            let range = match (entry.src, entry.kind) {
                (Some(range), _) => range,
                (None, AxisKind::Abs) => ask_range(entry.code)?,
                (None, AxisKind::Rel) => entry.axis.canonical_range(),
            };
            let table = match entry.kind {
                AxisKind::Abs => &mut abs_axes,
                AxisKind::Rel => &mut rel_axes,
            };
            table.insert(entry.code, (entry.axis, range));
        }
        Ok(Mapping { keys, abs_axes, rel_axes })
    }

    /// What one event means for the controller, if anything. Codes the config does
    /// not mention, and the EV_SYN batch markers, give None.
    pub fn translate(&self, event: InputEvent) -> Option<Action> {
        match event.kind {
            EV_KEY => {
                let button = *self.keys.get(&event.code)?;
                // 1 is a press and 0 a release. 2 is the key repeating while held,
                // which is still "down".
                let dir = if event.value != 0 { Dir::Down } else { Dir::Up };
                Some(Action::Digital { button, dir })
            }
            EV_ABS => Self::stretch(self.abs_axes.get(&event.code)?, event.value),
            EV_REL => Self::stretch(self.rel_axes.get(&event.code)?, event.value),
            _ => None,
        }
    }

    /// Put a raw axis value on the axis's canonical scale.
    fn stretch(&(axis, source): &(Axis, AxisRange), value: i32) -> Option<Action> {
        let value = AxisRange::remap(value, source, axis.canonical_range());
        Some(Action::Analog { axis, value })
    }
}
```

`poll` drains the device and hands what it understands to the state. The two error arms matter: `WouldBlock` is the normal end of a read, and any other error means the device is gone.

```rust src/input_device.rs
impl InputDevice {
    /// Open the device from the config, grabbed and non-blocking, and build its
    /// mapping by asking it for the ranges the config leaves out.
    pub fn open(config: &InputConfig) -> Result<InputDevice> {
        let device = EvdevDevice::open(&config.source, true, true)?;
        let mapping = Mapping::new(config, |code| device.abs_range(code))?;
        Ok(InputDevice { device, mapping })
    }

    /// The file descriptor, so the event loop can wait on it.
    pub fn fd(&self) -> std::os::fd::RawFd {
        self.device.fd()
    }

    /// Read everything the device has waiting and push the Actions into `state`.
    /// Keep reading until the kernel says there is nothing left, so a burst of events is
    /// never half handled.
    pub fn poll(&mut self, state: &mut ControllerState) -> Poll {
        // Room for 20 events of 24 bytes per read. A burst can be longer; the loop
        // simply reads again.
        let mut buffer = [0u8; 20 * 24];
        loop {
            match self.device.read_raw(&mut buffer) {
                // Reading 0 bytes means the file has ended: the device is gone.
                Ok(0) => return Poll::Gone,
                Ok(n) => {
                    for event in InputEvent::parse_all(&buffer[..n]) {
                        if let Some(action) = self.mapping.translate(event) {
                            state.push_action(action);
                        }
                    }
                }
                // Nothing left to read. For a non-blocking file this is how a read
                // normally ends.
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => return Poll::Idle,
                // Any other error (ENODEV when unplugged) means the device cannot be
                // used any more.
                Err(e) => {
                    log::warn!("lost a device: {e}");
                    return Poll::Gone;
                }
            }
        }
    }
}
```

### Task: predict, then press

Without running anything, write down what you expect the **first button byte** (index 3) to be when you hold: (a) A and B together; (b) the d-pad's up and right; (c) the left stick pushed fully right. Then check on your pad.

<details>
<summary>Solution</summary>

(a) A is bit 0 and B is bit 1: `0b11` = **3**. (b) Up is bit 4 and right is bit 7: 16 + 128 = **144**. (c) **0**, because a stick is an axis and lives at indices 7 and 8, where it becomes `FF 7F` and prints as `255, 127`.

</details>

### Big Task: an axis that lies

Add a config option, `"deadzone": 3000`, per axis entry. Any stick value with an absolute size below it reads as exactly 0. Where does it belong: in `translate`, in `build_input_report`, or in the state? Write the failing test **first**, and argue for your choice in the commit message. My answer: in `translate`, because the state and the report should never have to know that a pad is noisy.

## The chapter in brief

- Linux gives each device a file, and the file gives you 24 byte **events**: type, code, value. Use the `/dev/input/by-id/` names.
- Keep `unsafe` to a few lines and say why they are safe. Pin the arithmetic that builds ioctl numbers with a test.
- A `watch` command is how you write a config: **look first, then type**. Face buttons are named by *place*, and what a pad calls X the kernel may not.
- Split the **rules** from the **device**. Rules take data and give data, so tests can feed them anything.
- Give a function the *capability* it needs (a closure that asks for a range), not the hardware that has it.

**Next:** [Chapter 5](./05-the-virtual-controller.md). Polling every five milliseconds works, and wastes the machine. We will replace it with a proper wait, and then make the program a *controller*.
