---
title: "5. Waiting, and a Virtual Controller"
---


The loop at the end of the last chapter wakes up every five milliseconds, asks every device "anything?", and goes back to sleep. It works. It also means the program is *never* asleep for long, a pad that has been put down still costs a wake-up two hundred times a second, and an event that arrives just after a check waits up to five milliseconds before anyone looks at it. For a game, that delay is a feel you can notice.

The right shape is the opposite one: **sleep until something happens**, and be told what. Linux has a tool for that, `epoll`, and this chapter is about using it well.

## Step 7: an event loop

> **Commit 07: Waiting For Many Things At Once.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/c3ba9e5e4b72c2eefa72930d4bbebae5f768ee48).

![One loop, many things it can wake for](./images/event-loop.svg)

The picture is the idea. You give the kernel a list of files you care about: each real device, a timer, and (later) the virtual pad and a plug-in watcher. Then you call `epoll_wait`. The thread sleeps and uses no CPU. When any file has something to read, the call returns, and tells you **which one**. You deal with it and wait again.

**Assignment.** Write `src/event_loop.rs` with:

1. `Source`, an enum that says what woke us: `Input(slot)`, `Timer`, `Uhid`, `Inotify`.
2. `EventLoop` with `register(fd, source)`, `unregister(fd)` and `wait(timeout) -> Vec<Source>`.
3. `Timer::every(duration)`, a clock that wakes the loop regularly, with `acknowledge()` to say "I heard it".

### How does epoll say *which* file?

When you register a file you can attach one 64 bit number, and epoll hands the same number back when that file is ready. It is a sticky note on the file. We want to attach a whole `Source`, which can be `Input(3)`. So we squash it into the number, and unsquash it on the way back:

```rust src/event_loop.rs
const FIRST_INPUT_TOKEN: u64 = 16;

fn to_token(self) -> u64 {
    match self {
        Source::Uhid => 0,
        Source::Timer => 1,
        Source::Inotify => 2,
        Source::Input(slot) => FIRST_INPUT_TOKEN + slot as u64,
    }
}
```

The fixed ones get small numbers and the devices start at 16, leaving room to add more fixed ones without renumbering. The reverse, `from_token`, is a `match` that does the subtraction. This is the single most mistake-prone bit of the chapter, which makes it the one to test **first**:

```rust src/event_loop.rs
#[test]
fn tokens_survive_the_round_trip() {
    for source in [Source::Uhid, Source::Timer, Source::Inotify, Source::Input(0), Source::Input(41)] {
        assert_eq!(Source::from_token(source.to_token()), source);
    }
}
```

An off-by-one in the squashing would turn "device 0" into "the timer", and the program would run, misbehave and give no error. The test is two lines and catches it at once.

### Testing the real system calls, not a pretend version

It is tempting to mock `epoll`. I did not, because the thing most likely to be wrong is *my understanding of epoll*, and a mock would only repeat that understanding back to me. The real calls are cheap and need no hardware if you use the right files:

- **A timer file** (`timerfd`) wakes the loop on a schedule. Make it tick every 2 ms and check that `wait` returns `[Source::Timer]` three times in a row.
- **A pipe** is the simplest file you can make readable whenever you like. Register the read end as `Input(7)`, write a byte into the other end, and check that `wait` says `[Source::Input(7)]`.
- **Nothing registered**, a 5 ms timeout: the answer must be an empty list, not an error and not a hang.

```rust src/event_loop.rs
#[test]
fn a_timer_wakes_the_loop_again_and_again() {
    let event_loop = EventLoop::new().unwrap();
    let timer = Timer::every(Duration::from_millis(2)).unwrap();
    event_loop.register(timer.fd(), Source::Timer).unwrap();
    for _ in 0..3 {
        let ready = event_loop.wait(Some(Duration::from_millis(500))).unwrap();
        assert_eq!(ready, [Source::Timer]);
        timer.acknowledge();
    }
}
```

Pay attention to `timer.acknowledge()`. A timer file stays "readable" until you read the count of ticks out of it. If you forget, the loop wakes at once, forever, at full speed, and the CPU graph shows exactly what you have done. Of all the lines in this chapter, it is the one I would be most likely to forget.

### Task: provoke the spin

Comment out the `acknowledge` call in the test above and run it. What happens, and why does the test still pass?

<details>
<summary>Solution</summary>

It passes, and quickly: the file is *still readable* so each `wait` returns at once with `[Timer]`, and three of those is all the test asks for. The bug is real but the test cannot see it. To catch it you would need to check that a `wait` *after* an acknowledged tick actually sleeps. Add that: acknowledge, then `wait` with a 1 ms timer period and a very short timeout, and assert the elapsed time is at least a good fraction of the period. A passing test can be hiding a bug. Ask of each one: what would have to be wrong for this to fail?

</details>

### The signal that is not an error

`epoll_wait` can return early with the error `EINTR` because a signal arrived (even one nobody cares about, like a window resize on a terminal). It is not a failure. Loop and wait again:

```rust src/event_loop.rs
Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
```

Spot where the difference between "this is an error" and "this is the system politely interrupting" is a **kind**, not a message. That is the entire reason `io::ErrorKind` exists.

## The program grows a shape

`main` also changes in this step. It now has the form it will keep until the end:

1. Open one **slot** per device in the config (`Vec<Option<InputDevice>>`). A slot holds `Some(device)` while the device is there and `None` when it is not.
2. Register each open device with the loop as `Source::Input(slot)`.
3. Loop: `wait`, and for each source that woke us, either poll that device, or (for the timer) acknowledge it and print the report if it changed.
4. If a device says it is `Gone`, unregister it and put `None` in its slot.

The slot is the thing to hold on to. Because the number never changes, `Input(1)` always means "the second device in the config", even after it is unplugged, and when it comes back (next-next chapter) it goes into the same slot. Plain indices make this much simpler than a list that shrinks.

### Look: the pad, and then no pad

```bash
cargo run -- configs/xbox-style.json
```

Press A: the report changes, as before, but now the program sleeps in `epoll_wait` between events instead of waking on a fixed poll. Now **unplug the pad**: the program says `lost ...` and carries on running with an empty slot, and the timer keeps ticking. (A device that is not there when the program starts gets the same treatment: a warning, an empty slot, and no crash.)

### Big Task: why a timer at all?

The input is event driven, so why is there a 1 millisecond timer in the loop? Look at what it does in `main`: it builds the report and clears the relative axes. Work out why a mouse that is *moving* needs somebody to tell it to *stop*, when a stick that is held does not. (The answer is the state's `clear_motion`, and the 1000 microseconds written into the features payload in chapter 3 is a promise this timer keeps.) If you can think of a way to run without a timer, make a branch and try it.

### Try it

```bash
cargo test
cargo run -- configs/xbox-style.json
```

37 tests pass.

Commit as `07 Waiting For Many Things At Once`.


### Halfway: in brief

- **Sleep until something happens.** `epoll` tells you which file woke you; attach a number to each and decode it on the way back.
- Test the real system calls with files you can control: a timer and a pipe.
- A timer you forget to acknowledge turns the loop into a spin.
- `EINTR` is not a failure. An early return from a signal means "wait again".
- Give each device a **slot** with a stable number, so unplugging and re-plugging has somewhere to go.

---

## The virtual controller

Until now the program has read a pad and *described* what it would send. In this chapter it sends it. When you run it, Linux gets a **new gamepad**: one that no screwdriver ever touched, whose buttons move when your real pad's buttons move. It is the moment the project becomes a remapper.

### How do you make a device out of nothing?

There is a file for it, `/dev/uhid` ("user space HID"). You write a *create* request to it and the kernel invents a HID device, the same kind of thing a USB pad is. You describe it, with a name, a vendor number, and above all a **report descriptor**: a small program of bytes that tells the system what the device's reports look like. After that, every report you write to the file is delivered to games exactly as if a pad had sent it.

The descriptor is the contract. If it says "report 1 is 64 bytes, buttons at the start", then the 64 bytes we built in chapter 3 must be exactly that. If our report builder and our descriptor disagree about one byte, the game will still run, and every button will be on the wrong peg.

That makes the interesting test of this chapter a very particular one.

### Step 8: the plan

> **Commit 08: Creating The Virtual Controller.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/b3ee24c0b454c00b120a5b7d19f8e31bc0f8ccf3).

**Assignment.**

1. `HID_DESCRIPTOR`, a byte array in `sinput.rs` (copy it from the SInput page; it is long and boring).
2. A **test that reads the descriptor and checks it against `build_input_report`**.
3. `src/uhid.rs`: `VirtualPad::create(config)`, `send_report(&report)`, and `handle_requests()`, which answers the one question games ask.
4. `main` sends the report on every timer tick.

#### First, the test (the descriptor walker)

A report descriptor is a list of small items, each a one byte prefix then 0, 1, 2 or 4 bytes of data. The prefix says what the item is (`Report Size`, `Report Count`, `Input`, ...). You can **walk it** and add up how many bits the reports take: every `Input` item contributes `size × count` bits. If the descriptor says 64 bytes, and `build_input_report` returns an array of 64 bytes, they agree about the size at least. I wrote the test before I looked at any other of the code:

```rust src/sinput.rs
#[test]
fn the_descriptor_promises_the_report_we_build() {
    // Add up what the descriptor says one input report holds.
    let bits = input_bits_in_descriptor(HID_DESCRIPTOR);
    // Plus eight for the report id.
    assert_eq!((bits + 8) / 8, INPUT_REPORT_SIZE);
}
```

The walker itself, `input_bits_in_descriptor`, is a dozen lines in the test module: loop over the bytes, split each prefix into its `size` (low two bits; the value 3 means four bytes), its type, and its tag; keep the current report size and count; and add `size * count` whenever the item is an `Input`. I left the writing of it to you, since it is a good exercise in reading a format from a spec.

<details>
<summary>Hint: the bit twiddling</summary>

A short item's prefix byte is `tttt ttss`: the top six bits are the tag and type, the bottom two the number of data bytes (0, 1, 2, or 4 when the bits say 3). You only need to recognise three prefixes:

- `0x75`: Report Size (bits per field),
- `0x95`: Report Count (how many fields),
- `0x81`: Input (add `size * count` to the total).

Everything else, skip over using its length. The one trap is that `Report ID` (`0x85`) is in the stream too; it does not contribute any bits but it is 1 byte of data you must step over.

</details>

#### Writing the kernel's structs by hand

The `UHID_CREATE2` request has a precise shape, declared in C as a packed struct holding another packed struct inside a union. We write the same in Rust with `#[repr(C, packed)]`:

```rust src/uhid.rs
#[repr(C, packed)]
#[derive(Clone, Copy)]
struct Create2 {
    name: [u8; 128],
    phys: [u8; 64],
    uniq: [u8; 64],
    rd_size: u16,
    bus: u16,
    vendor: u32,
    product: u32,
    version: u32,
    country: u32,
    rd_data: [u8; DATA_MAX],
}
```

`packed` means "no padding between fields", which is how the kernel declared it. If you leave it off, Rust may add gaps to make fields aligned, and every field after the first gap is in the wrong place. You will not get an error, because the kernel receives bytes, and it takes bytes to mean what *it* thinks they do.

This is a good place for a guard that costs nothing to run: a **compile time assert**.

```rust src/uhid.rs
const _: () = assert!(EVENT_SIZE == 4380, "our Event must be as big as the kernel's struct uhid_event");
const _: () = assert!(size_of::<Create2>() == 4372);
```

The numbers came from `sizeof(struct uhid_event)` in a C program (4 bytes of kind and 4376 of payload). If I ever change a field the wrong way, the *build* fails, which is a far better place to find it than a game.

A second test checks the offsets. Do the sum by hand, then check it: kind is 4 bytes, then a 128 byte name, a 64 byte `phys`, a 64 byte `uniq`, then `rd_size` and `bus` (2 each), and four `u32`s (16 bytes): the descriptor starts at 4 + 128 + 64 + 64 + 2 + 2 + 16 = **280**.

```rust src/uhid.rs
assert_eq!(bytes.len(), 4380);
assert_eq!(u32::from_ne_bytes(bytes[..4].try_into().unwrap()), UHID_CREATE2);
assert_eq!(&bytes[4..8], b"Pad\0");
assert_eq!(&bytes[280..283], &[1, 2, 3]); // where the descriptor begins
```

#### The question every game asks

SInput has one two-way conversation. Right after the device appears, a game (or SDL on its behalf) writes an **output report** (id 3, command 2) which means "what can you do?". We answer with the 24 byte features payload from chapter 3, wrapped in a reply (report id 2, command 2). Everything else we ignore for now:

```rust src/uhid.rs
pub fn is_features_request(data: &[u8]) -> bool {
    data.len() >= 2 && data[0] == 0x03 && data[1] == 0x02
}
```

Write the test for *this* one carefully. The function is three comparisons, and I got the shortest possible version wrong the first time (it would panic on an empty input):

```rust src/uhid.rs
assert!(is_features_request(&[0x03, 0x02, 0, 0]));
assert!(!is_features_request(&[0x03, 0x01]), "another command");
assert!(!is_features_request(&[0x04, 0x02]), "another report");
assert!(!is_features_request(&[0x03]), "too short to hold a command");
assert!(!is_features_request(&[]));
```

I also found a real bug here by testing: my helper for filling the name fields, `copy_text`, assumed the field was already zero. Make it write "a very long name" into an 8 byte field that was full of `0xFF` and see what it leaves behind:

```rust src/uhid.rs
let mut field = [0xFFu8; 8];
copy_text(&mut field, "a very long name");
assert_eq!(&field, b"a very \0");
```

The fix is one line (`field.fill(0)` first), and the lesson is that code which depends on "this is probably already clean" is a bug waiting for the second call.

#### The permission

Opening `/dev/uhid` needs permission. By default only root has it. The quickest way to try this chapter, which lasts until the next reboot:

```bash
sudo setfacl -m u:$USER:rw /dev/uhid
```

and the permanent one is the udev rule in chapter 6. If the program says *cannot open /dev/uhid*, this is why.

### Look: a gamepad appears

```bash
cargo run -- configs/xbox-style.json
```

![The virtual pad appears in the system](./images/term-virtual-pad.png)

Leave it running and, in a second terminal, ask the kernel what it knows:

```bash
grep -A8 "Remapped Gamepad" /proc/bus/input/devices
```

Two lines matter. `Vendor=2e8a Product=10c6` is the Handheld Legend identity SInput expects. And the line starting `H: Handlers=` shows `event25 js1` on my machine: the kernel has made an event file *and* a joystick file for it, just as for a real pad. Press **A** on the real pad. Then, in a third terminal, read the virtual one:

```bash
cargo run -- watch /dev/input/event25      # use the number you found above
```

My A press arrived as code `0x130`, value 1, then value 0: the same event the real pad made, now coming from a pad that is made of software. I did exactly this on the Kreo pad.

#### What I did not test, and you should

I confirmed the device appears, that its events follow my real pad, and the counted sizes in the tests above. I did **not** check it with SDL's `testcontroller` tool or with Steam, which is the real proof that "a game would recognise it as an Xbox pad". The chapter 3 payload says it should. It is a good Task:

#### Task: ask SDL

Install a tool that uses SDL's gamepad database (`sdl2-jstest`, `sdl-jstest`, or the `testcontroller` program built from the SDL source tree) and see what it calls the virtual pad. Which letters does it draw on the face buttons? If it says "Xbox 360" and draws A B X Y, the one byte `0x3F` in chapter 3 is doing its job.

<details>
<summary>If it does not</summary>

Check the order of suspects: (1) is it SDL 3? SInput support is newer than SDL 2; (2) is your user allowed to read the `event` and `hidraw` files of the new device (the udev rule gives that); (3) does `watch` on the virtual device show the right events at all? If (3) is fine and the others are not, the fault is on the SDL side, not yours.

</details>

#### Big Task: rumble

Games can send *output* reports that ask for vibration. We ignore them (`log::debug!("ignoring an output report")`). Decode one from the SInput page, forward it to the real pad's evdev file with a `FF_RUMBLE` effect, and work out how to make that testable without a motor.

#### Try it

```bash
cargo test
```

42 tests pass at this step.

Commit as `08 Creating The Virtual Controller`.


### The chapter in brief

- `/dev/uhid` turns a file write into a device. The **descriptor** is the contract; test it against the report you build.
- Spell the kernel's structs with `repr(C, packed)`, and check their size at **compile time**.
- A function that assumes its input is clean fails on the second call. Clear first.
- Seeing the device appear in `/proc/bus/input/devices` and speaking the real pad's events is a fine check, but it is not the same as a game accepting it.

**Next:** [Chapter 6](./06-unplug-and-plug-back-in.md). What happens when somebody pulls the cable?
