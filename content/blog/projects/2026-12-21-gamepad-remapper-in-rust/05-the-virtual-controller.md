---
title: "5. Waiting, and a Virtual Controller: epoll and /dev/uhid"
---

Chapter 4 ended with a loop that wakes every five milliseconds, asks every device "anything?", and goes back to sleep. It works. It also means the program is never asleep for long, a pad that has been put down still costs two hundred wake-ups a second, and an event that arrives just after a check waits up to five milliseconds before anyone looks at it. For a game that delay is a feel you can notice.

This chapter fixes that, and then does the thing the project exists for: it makes the program a *controller*, a device that Linux, and games, will see.

## Sleep until something happens

![One loop, many things it can wake for](./images/event-loop.svg)

*The kernel is handed a list of files, and wakes the program when any one of them has something to say.*

The right shape is the opposite of polling: **sleep until something happens, and be told what**. Linux has a call for that, `epoll`. You give the kernel a list of files you care about: each real device, a timer, and later the virtual pad and a plug-in watcher. Then you call `epoll_wait`. The thread sleeps and uses no CPU. When any file has something to read, the call returns and tells you **which one**.

How does epoll say *which*? When you register a file you can attach one 64 bit number, and epoll hands it back when that file is ready. It is a sticky note on the file. We want to attach a whole `Source`, which can be `Input(3)`, so we squash it into the number, and unsquash it on the way back. The fixed sources get small numbers, and devices start at 16, which leaves room for more fixed ones without renumbering. This is the most mistake-prone bit of the step, so it is the one to test first: an off-by-one would turn "device 0" into "the timer", and the program would run, misbehave and give no error.

It is tempting to mock `epoll` in tests. I did not, because the thing most likely to be wrong is *my understanding of epoll*, and a mock would only repeat that understanding back to me. The real calls need no hardware if you use the right files: a **timer file** (`timerfd`) wakes the loop on a schedule, and a **pipe** is the simplest file you can make readable whenever you like.

Two traps:

- A timer file stays readable until you read the count of ticks out of it. If you forget (`acknowledge`), the loop wakes at once, for ever, at full speed.
- `epoll_wait` can return early with the error `EINTR` because a signal arrived. That is not a failure: loop and wait again. It is the case for `io::ErrorKind`, where the *kind* and not the message tells you what to do.

### Assignment 7: Waiting For Many Things At Once

Here is the assignment:

- Create `src/event_loop.rs` with `enum Source { Uhid, Timer, Inotify, Input(usize) }`, `to_token()` and `from_token()`, where `Input(slot)` is `16 + slot` and the others are 0, 1 and 2.
- Add `EventLoop` with `new()`, `register(fd, source)`, `unregister(fd)` and `wait(timeout) -> io::Result<Vec<Source>>`, which retries on `EINTR`.
- Add `Timer::every(duration)` (a `timerfd` on `CLOCK_BOOTTIME`), with `fd()` and `acknowledge()`.
- Write the four tests below, using the real system calls: a pipe and a timer. No mocks.
- Change `main` to hold one **slot** per device in the config (`Vec<Option<InputDevice>>`), register each open device as `Source::Input(slot)`, wait on the loop with a 1 millisecond timer, poll the device that woke us, and when `poll` says `Gone`, unregister it and put `None` in its slot. On each timer tick, print the report if it changed, then `clear_motion()`.
- A device that is not there at the start gets a warning (`not connected yet: …`) and an empty slot. It must not stop the program.
- Hint: the slot is the thing to hold on to. Because the number never changes, `Input(1)` always means "the second device in the config", even after it is unplugged, and chapter 6 puts it back in the same slot.

The tests start with the round trip of the sticky notes, then the real calls:

```rust src/event_loop.rs
    /// Every kind of Source, including a high slot number, comes back from its
    /// token.
    #[test]
    fn tokens_survive_the_round_trip() {
        for source in [Source::Uhid, Source::Timer, Source::Inotify, Source::Input(0), Source::Input(41)] {
            assert_eq!(Source::from_token(source.to_token()), source);
        }
    }

    /// With nothing registered, wait times out with an empty list instead of
    /// blocking.
    #[test]
    fn nothing_ready_means_an_empty_answer() {
        let event_loop = EventLoop::new().unwrap();
        let ready = event_loop.wait(Some(Duration::from_millis(5))).unwrap();
        assert!(ready.is_empty());
    }

    /// A 2 ms timer wakes the loop three times in a row when each tick is
    /// acknowledged.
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

    /// A pipe stands in for a device: quiet before the write, reported as its own
    /// slot after, and silent again once unregistered.
    #[test]
    fn a_readable_file_reports_its_own_slot() {
        let mut ends = [0 as RawFd; 2];
        // SAFETY: pipe writes two descriptors into an array of two.
        check(unsafe { libc::pipe(ends.as_mut_ptr()) }).unwrap();
        let (read_end, write_end) = unsafe { (OwnedFd::from_raw_fd(ends[0]), OwnedFd::from_raw_fd(ends[1])) };

        let event_loop = EventLoop::new().unwrap();
        event_loop.register(read_end.as_raw_fd(), Source::Input(3)).unwrap();
        assert!(event_loop.wait(Some(Duration::from_millis(5))).unwrap().is_empty());

        // SAFETY: one byte from a valid byte string to an open pipe.
        unsafe { libc::write(write_end.as_raw_fd(), b"x".as_ptr().cast(), 1) };
        assert_eq!(event_loop.wait(Some(Duration::from_millis(500))).unwrap(), [Source::Input(3)]);

        event_loop.unregister(read_end.as_raw_fd()).unwrap();
        assert!(event_loop.wait(Some(Duration::from_millis(5))).unwrap().is_empty());
    }
```

Read the timer test closely: it passes quickly *even if you forget `acknowledge`*, because a file that is still readable makes each `wait` return at once. A passing test can hide a bug, and the question to ask of each one is: what would have to be wrong for this to fail?

### Check your work

```bash
cargo test
cargo run -- configs/xbox-style.json
```

37 tests pass. Press **A** and the report changes, as before, but now the program sleeps in `epoll_wait` between events. Then **unplug the pad**. The program says `lost …` and keeps running with an empty slot, and the timer keeps ticking. Commit it as `07 Waiting For Many Things At Once`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/e68a9d44b2f127ad782c6376a64b57fe0e6624bf">Code review: 07 Waiting For Many Things At Once</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/e68a9d44b2f127ad782c6376a64b57fe0e6624bf.patch">Patch for step 7</a>
</div>

### Code review

The sticky notes, and the two directions of the squashing:

```rust src/event_loop.rs
impl Source {
    /// The number stored with a file descriptor in epoll.
    fn to_token(self) -> u64 {
        match self {
            Source::Uhid => 0,
            Source::Timer => 1,
            Source::Inotify => 2,
            Source::Input(slot) => FIRST_INPUT_TOKEN + slot as u64,
        }
    }

    /// And back again, when epoll reports that file as ready.
    fn from_token(token: u64) -> Source {
        match token {
            0 => Source::Uhid,
            1 => Source::Timer,
            2 => Source::Inotify,
            n => Source::Input((n - FIRST_INPUT_TOKEN) as usize),
        }
    }
}
```

`wait` is the one place with an `unsafe` call that matters. The `EINTR` arm is the signal case from above:

```rust src/event_loop.rs
impl EventLoop {
    /// Create the epoll instance. CLOEXEC keeps it from leaking into programs we
    /// might start.
    pub fn new() -> io::Result<EventLoop> {
        let fd = check(unsafe { libc::epoll_create1(libc::EPOLL_CLOEXEC) })?;
        // SAFETY: epoll_create1 just returned this descriptor, and nothing else owns
        // it.
        Ok(EventLoop { epoll: unsafe { OwnedFd::from_raw_fd(fd) } })
    }

    /// Wake up when `fd` has something to read, and say it was `source`.
    pub fn register(&self, fd: RawFd, source: Source) -> io::Result<()> {
        let mut event = libc::epoll_event { events: libc::EPOLLIN as u32, u64: source.to_token() };
        check(unsafe { libc::epoll_ctl(self.epoll.as_raw_fd(), libc::EPOLL_CTL_ADD, fd, &mut event) })?;
        Ok(())
    }

    /// Stop watching `fd`. Must happen before the file is closed, while epoll still
    /// knows it.
    pub fn unregister(&self, fd: RawFd) -> io::Result<()> {
        check(unsafe { libc::epoll_ctl(self.epoll.as_raw_fd(), libc::EPOLL_CTL_DEL, fd, std::ptr::null_mut()) })?;
        Ok(())
    }

    /// Sleep until at least one registered file is ready, or the timeout passes
    /// (None waits for ever), and return who is ready. Up to 16 at a time; any others are
    /// reported next time.
    pub fn wait(&self, timeout: Option<Duration>) -> io::Result<Vec<Source>> {
        let mut events = [libc::epoll_event { events: 0, u64: 0 }; 16];
        let timeout_ms = timeout.map_or(-1, |t| t.as_millis() as libc::c_int);
        let ready = loop {
            let n = unsafe {
                libc::epoll_wait(self.epoll.as_raw_fd(), events.as_mut_ptr(), events.len() as libc::c_int, timeout_ms)
            };
            match check(n) {
                Ok(n) => break n as usize,
                // A signal arrived while we slept. Nothing is wrong: just wait
                // again.
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => return Err(e),
            }
        };
        Ok(events[..ready].iter().map(|e| Source::from_token(e.u64)).collect())
    }
}
```

`main` now has the shape it keeps to the end. Look at what happens in each arm, and that a lost device is *unregistered* before its slot is emptied:

```rust src/main.rs
fn main() -> Result<()> {
    // Log at info level unless RUST_LOG says otherwise; RUST_LOG=debug shows the
    // chatty messages.
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let mut args = std::env::args().skip(1);
    // The first argument is either a command (watch, gui) or the config path.
    let Some(first) = args.next() else {
        bail!("usage: gamepad-remapper <config.json>\n       gamepad-remapper watch <device>");
    };

    // `watch <device>` prints a device's raw events, to find out which code each
    // button and axis has before writing a config.
    if first == "watch" {
        let Some(device) = args.next() else {
            bail!("usage: gamepad-remapper watch /dev/input/by-id/<your device>");
        };
        return watch(&device);
    }
    // Anything else is the path of a config file.
    let config_path = first;

    // Read and check the config before anything else, so a typo is reported before
    // any device is touched.
    let config = config::Config::load(&config_path)?;
    // Say what was read from the config, one line per device.
    for input in &config.inputs {
        log::info!(
            "{}: {} keys, {} axes",
            input.source,
            input.keys.len(),
            input.axes.len()
        );
    }

    // From here on the program sleeps in epoll until a device, the timer or the
    // virtual pad needs it.
    let event_loop = EventLoop::new()?;

    // One slot per config input, in config order. None while that device is
    // unplugged. A slot's number is also its epoll Source and its index in config.inputs.
    let mut devices: Vec<Option<InputDevice>> = Vec::new();
    for (slot, input) in config.inputs.iter().enumerate() {
        match InputDevice::open(input) {
            Ok(device) => {
                event_loop.register(device.fd(), Source::Input(slot))?;
                log::info!("connected {}", input.source);
                devices.push(Some(device));
            }
            // A missing device is not an error: it can be connected later.
            Err(e) => {
                log::warn!("not connected yet: {e:#}");
                devices.push(None);
            }
        }
    }

    // One report every millisecond, like a wired pad.
    let timer = Timer::every(Duration::from_millis(1))?;
    event_loop.register(timer.fd(), Source::Timer)?;

    let mut state = ControllerState::new();
    // Until the virtual pad exists (step 8), the report is printed, and only when it
    // changes.
    let mut last_report = sinput::build_input_report(&state);

    loop {
        // Sleep until something is ready, then handle each ready source.
        for source in event_loop.wait(None)? {
            match source {
                Source::Input(slot) => {
                    // The device may have been dropped earlier in this same batch.
                    let Some(device) = devices[slot].as_mut() else { continue };
                    // Unplugged: stop watching it and free its slot.
                    if device.poll(&mut state) == Poll::Gone {
                        log::warn!("lost {}", config.inputs[slot].source);
                        event_loop.unregister(device.fd())?;
                        devices[slot] = None;
                    }
                }
                // Time for a report. The tick must be acknowledged, or the timer
                // stays ready and epoll wakes us at once, over and over.
                Source::Timer => {
                    timer.acknowledge();
                    let report = sinput::build_input_report(&state);
                    if report != last_report {
                        println!("{report:?}");
                        last_report = report;
                    }
                    // Gyro movement has been reported, so start counting again from
                    // zero.
                    state.clear_motion();
                }
                // Nothing creates these sources yet.
                Source::Uhid | Source::Inotify => {}
            }
        }
    }
}
```

### Task: provoke the spin

Comment out the `acknowledge` call in the timer's test and run it. What happens, and why does the test still pass?

<details>
<summary>Solution</summary>

It passes, and quickly. The file is *still readable*, so each `wait` returns at once with `[Timer]`, and three of those is all the test asks for. The bug is real but the test cannot see it. To catch it you would acknowledge a tick and check that the next `wait`, with a timer period of a few milliseconds, *sleeps* for a good fraction of the period.

</details>

### Big Task: why a timer at all?

The input is event driven, so why is there a 1 millisecond timer in the loop? Look at what it does in `main`: it builds the report and clears the relative axes. Work out why a mouse that is *moving* needs somebody to say it *stopped*, when a held stick does not. (The features payload from chapter 3 promises a report every 1000 microseconds, and this timer is what keeps that promise.)

## A pad made of nothing

Until now the program has read a pad and *described* what it would send. Now it sends. When it runs, Linux gets a **new gamepad**: one no screwdriver ever touched, whose buttons move when your real pad's buttons move.

There is a file for it, **`/dev/uhid`** ("user space HID"). You write a *create* request to it and the kernel invents a HID device, the same kind of thing a USB pad is. You describe it with a name, a vendor number and above all a **report descriptor**: a small program of bytes that tells the system what the device's reports look like. After that, every report you write to the file reaches games exactly as if a pad had sent it.

The descriptor is the contract. If it says "report 1 is 64 bytes, buttons at the start", the 64 bytes we built in chapter 3 must be exactly that. If our report builder and our descriptor disagree about one byte, a game will still run, and every button will be on the wrong peg. So the most interesting test in this half is a particular one: a **walker** that reads the descriptor and checks it against `build_input_report`.

A report descriptor is a list of small items, each a prefix byte then 0, 1, 2 or 4 bytes of data. The prefix's low two bits say how many data bytes follow (3 means four), and the rest says what the item is: `Report ID`, `Report Size` (bits per field), `Report Count` (how many fields), `Input` (add `size × count` bits to the total). Walk it, add up the bits, and compare.

### The kernel's structs, spelled out

The `UHID_CREATE2` request has a precise shape, declared in C as a packed struct holding another packed struct inside a union. We write the same in Rust with `#[repr(C, packed)]`. `packed` means "no padding between fields", which is how the kernel declared it. Leave it off and Rust may add gaps to align fields, and every field after the first gap lands in the wrong place. You get no error: the kernel receives bytes, and takes them to mean what *it* thinks they do.

That calls for a guard that costs nothing to run, a **compile time assert**: our `Event` must be exactly 4380 bytes, the size of the kernel's `struct uhid_event` (4 bytes of kind and 4376 of payload). If a field ever changes the wrong way, the *build* fails, which is a far better place to find it than a game.

### The question every game asks

SInput has one two-way conversation. Right after the device appears, a game (or SDL on its behalf) writes an **output report** with id 3 and command 2, which means "what can you do?". We answer with the 24 byte features payload from chapter 3, wrapped in a reply with report id 2 and command 2. Everything else we ignore for now.

### Assignment 8: Creating The Virtual Controller

Here is the assignment:

- Add `HID_DESCRIPTOR` to `src/sinput.rs` (it is a long byte table, copied from the SInput page), and the test below that walks it.
- Create `src/uhid.rs` with `#[repr(C, packed)]` structs `Create2`, `Input2`, a `union Payload`, and `Event`, with `const _: () = assert!(EVENT_SIZE == 4380, …)` and `size_of::<Create2>() == 4372`.
- The device is named `Remapped Gamepad`, bus USB (3), vendor `0x2E8A`, product `0x10C6`, uniq `000000000002`.
- Add `copy_text(field, text)`, which fills a name field, cuts text that is too long, and always leaves a final zero.
- Add `features_reply(payload) -> [u8; 64]` (bytes 0 and 1 are `02 02`, the payload follows) and `is_features_request(data) -> bool` (`03 02` at the start, and false for anything shorter).
- Add `VirtualPad::create(&Config)`, `send_report(&report)` and `handle_requests()`. A missing `/dev/uhid` gives `cannot open /dev/uhid (see the README about permissions)`.
- In `main`, create the pad, register it as `Source::Uhid`, and send the report on every timer tick.
- Hint: write the offset test by hand first. Kind is 4 bytes, then a 128 byte name, a 64 byte `phys`, a 64 byte `uniq`, then `rd_size` and `bus` (2 each) and four `u32`s (16), so the descriptor begins at 4 + 128 + 64 + 64 + 2 + 2 + 16 = **280**.

The walker test and its helper come from the descriptor's own rules:

```rust src/sinput.rs
    /// A tiny descriptor reader for the test below: walks the items and adds up size
    /// times count for every Input item, per report id.
    fn input_bits_per_report(descriptor: &[u8]) -> Vec<(u8, usize)> {
        let (mut report_id, mut size, mut count) = (0u8, 0usize, 0usize);
        let mut reports: Vec<(u8, usize)> = Vec::new();
        let mut at = 0;
        while at < descriptor.len() {
            let prefix = descriptor[at];
            // The low two bits of an item's first byte give its data length: 0, 1,
            // 2, or 3 meaning 4.
            let data_len = match prefix & 3 {
                3 => 4,
                n => n as usize,
            };
            let mut data = 0usize;
            for (i, byte) in descriptor[at + 1..at + 1 + data_len].iter().enumerate() {
                data |= (*byte as usize) << (8 * i);
            }
            // The rest of the first byte says which item it is: Report ID, Report
            // Size, Report Count, or Input.
            match prefix & 0xFC {
                0x84 => report_id = data as u8,
                0x74 => size = data,
                0x94 => count = data,
                0x80 => {
                    match reports.iter_mut().find(|(id, _)| *id == report_id) {
                        Some((_, bits)) => *bits += size * count,
                        None => reports.push((report_id, size * count)),
                    }
                }
                _ => {}
            }
            at += 1 + data_len;
        }
        reports
    }

    /// The descriptor must describe exactly the 64 bytes build_input_report writes,
    /// or a game would read our bytes in the wrong places.
    #[test]
    fn the_descriptor_promises_the_report_we_build() {
        let reports = input_bits_per_report(HID_DESCRIPTOR);
        let main_report_bytes = reports[0].1 / 8 + 1;
        assert_eq!(reports[0].0, 1);
        assert_eq!(main_report_bytes, INPUT_REPORT_SIZE);
        assert_eq!(reports[1].0, 2);
        assert_eq!(reports[1].1 / 8 + 1, 64);
    }
```

The other tests are small and each pins one decision. The reply is wrapped in its header, only the exact output report counts as a features request (one of them is the empty input, which an earlier version of mine would have panicked on), a create request has the right size and offsets, and a long name is cut and not overflowed:

```rust src/uhid.rs
    /// The reply starts with report 2 and command 2, carries the payload, and is
    /// zero after it.
    #[test]
    fn the_features_reply_is_wrapped_in_its_header() {
        let payload = [0xAB; FEATURES_PAYLOAD_SIZE];
        let reply = features_reply(&payload);
        assert_eq!(&reply[..2], &[0x02, 0x02]);
        assert_eq!(&reply[2..26], &payload);
        assert!(reply[26..].iter().all(|&b| b == 0));
    }

    /// Only report 3 with command 2 is a features request, and a short report is
    /// not one.
    #[test]
    fn only_the_right_output_report_counts_as_a_features_request() {
        assert!(is_features_request(&[0x03, 0x02, 0, 0]));
        assert!(!is_features_request(&[0x03, 0x01]), "another command");
        assert!(!is_features_request(&[0x04, 0x02]), "another report");
        assert!(!is_features_request(&[0x03]), "too short to hold a command");
        assert!(!is_features_request(&[]));
    }

    /// The bytes we write match the kernel's layout: the type first, the name at
    /// offset 4, and the descriptor at offset 280.
    #[test]
    fn a_created_request_starts_with_its_kind_and_carries_the_descriptor() {
        let mut event = Event::new(UHID_CREATE2);
        let create = unsafe { &mut event.payload.create2 };
        copy_text(&mut create.name, "Pad");
        create.rd_data[..3].copy_from_slice(&[1, 2, 3]);

        let bytes = event.as_bytes();
        assert_eq!(bytes.len(), 4380);
        assert_eq!(u32::from_ne_bytes(bytes[..4].try_into().unwrap()), UHID_CREATE2);
        assert_eq!(&bytes[4..8], b"Pad\0");
        assert_eq!(&bytes[280..283], &[1, 2, 3]);
    }

    /// A name longer than the field is cut, and the last byte stays the closing
    /// zero.
    #[test]
    fn long_names_are_cut_not_overflowed() {
        let mut field = [0xFFu8; 8];
        copy_text(&mut field, "a very long name");
        assert_eq!(&field, b"a very \0");
    }
```

The last of them found a real bug. My first `copy_text` assumed the field was already zero, so writing a long name into a field full of `0xFF` left old bytes behind. The fix is one line (`field.fill(0)` first), and the lesson is that code which depends on "this is probably clean already" is a bug waiting for its second call.

### The permission

Opening `/dev/uhid` needs permission, and by default only root has it. The quick way, which lasts until the next reboot:

```bash
sudo setfacl -m u:$USER:rw /dev/uhid
```

The permanent fix is the udev rule in chapter 6. If the program says *cannot open /dev/uhid*, this is why.

### Check your work

```bash
cargo test
cargo run -- configs/xbox-style.json
```

42 tests pass. Leave the program running, and in a second terminal ask the kernel what it knows:

```bash
grep -A8 "Remapped Gamepad" /proc/bus/input/devices
```

![The virtual pad appears in the system](./images/term-virtual-pad.png)

*A new device, "Remapped Gamepad", with the vendor and product SInput expects, and its own event and joystick files.*

`Vendor=2e8a Product=10c6` is the Handheld Legend identity. The line starting `H: Handlers=` shows `event25 js1` on my machine: the kernel made an event file *and* a joystick file for it, just as for a real pad. Press **A** on the real pad, and in a third terminal read the virtual one (use the number you found above):

```bash
cargo run -- watch /dev/input/event25
```

My A press arrived as code `0x130`, value 1, then value 0: the same event the real pad made, now coming from a pad that is made of software. I did exactly this on the Kreo pad. Commit it as `08 Creating The Virtual Controller`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/37fa26946abbe6fa2dfe6f9aacc1e4fede12806d">Code review: 08 Creating The Virtual Controller</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/37fa26946abbe6fa2dfe6f9aacc1e4fede12806d.patch">Patch for step 8</a>
</div>

### Code review

The three structs and the compile time asserts are the part to read twice, because everything else trusts them:

```rust src/uhid.rs
/// struct uhid_create2_req, field by field. packed, because the kernel's struct has
/// no padding: rd_size sits right after the 64-byte uniq field.
#[repr(C, packed)]
#[derive(Clone, Copy)]
struct Create2 {
    // name, phys and uniq are C strings in fixed buffers of the kernel's sizes.
    name: [u8; 128],
    phys: [u8; 64],
    uniq: [u8; 64],
    // The report descriptor's length, then the descriptor itself in rd_data.
    rd_size: u16,
    bus: u16,
    vendor: u32,
    product: u32,
    version: u32,
    country: u32,
    rd_data: [u8; DATA_MAX],
}

/// struct uhid_input2_req: the length of the report, then the report.
#[repr(C, packed)]
#[derive(Clone, Copy)]
struct Input2 {
    size: u16,
    data: [u8; DATA_MAX],
}

/// The part of uhid_event after the type: one of the request structs, depending on
/// the type. `raw` is the largest member and gives the union the kernel's size.
#[repr(C, packed)]
#[derive(Clone, Copy)]
union Payload {
    create2: Create2,
    input2: Input2,
    raw: [u8; PAYLOAD_SIZE],
}

/// struct uhid_event: a u32 type, then the payload.
#[repr(C, packed)]
#[derive(Clone, Copy)]
struct Event {
    kind: u32,
    payload: Payload,
}
```

`create` fills in the `create2` shape of the union, writes it, and remembers the features answer for later. The `unsafe` blocks are as small as they can be, each with its reason:

```rust src/uhid.rs
impl VirtualPad {
    /// Open /dev/uhid and ask the kernel to create our gamepad.
    pub fn create(config: &Config) -> Result<VirtualPad> {
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            // Non-blocking, so that handle_requests can read until nothing is left
            // and return.
            .custom_flags(libc::O_NONBLOCK)
            .open("/dev/uhid")
            .context("cannot open /dev/uhid (see the README about permissions)")?;

        let mut event = Event::new(UHID_CREATE2);
        // SAFETY: the message is a CREATE2, so create2 is the member the kernel
        // will read.
        let create = unsafe { &mut event.payload.create2 };
        copy_text(&mut create.name, "Remapped Gamepad");
        // uniq is the id the system lists for this device. The serial a game reads
        // is a separate thing, in the features answer.
        copy_text(&mut create.uniq, "000000000002");
        create.rd_size = HID_DESCRIPTOR.len() as u16;
        create.bus = BUS_USB;
        create.vendor = VENDOR_ID;
        create.product = PRODUCT_ID;
        create.rd_data[..HID_DESCRIPTOR.len()].copy_from_slice(HID_DESCRIPTOR);

        let mut pad = VirtualPad {
            file,
            features: features_reply(&sinput::build_features_payload(
                &config.derive_features(),
                &config.output_config(),
                config.gyro_max,
            )),
        };
        // Writing the CREATE2 message is what makes the device appear.
        pad.file.write_all(event.as_bytes()).context("the kernel refused to create the virtual device")?;
        Ok(pad)
    }

    /// The file descriptor, so the event loop can tell us when a game writes to the
    /// pad.
    pub fn fd(&self) -> RawFd {
        self.file.as_raw_fd()
    }

    /// Send one input report: the controller's current state.
    pub fn send_report(&mut self, report: &[u8; INPUT_REPORT_SIZE]) -> io::Result<()> {
        self.send_data(report)
    }

    /// Wrap 64 bytes in an INPUT2 message and write it.
    fn send_data(&mut self, data: &[u8; 64]) -> io::Result<()> {
        let mut event = Event::new(UHID_INPUT2);
        // SAFETY: the message is an INPUT2, so input2 is the member the kernel will
        // read.
        let input = unsafe { &mut event.payload.input2 };
        input.size = data.len() as u16;
        input.data[..data.len()].copy_from_slice(data);
        self.file.write_all(event.as_bytes())
    }

    /// Read every message the kernel has for us. A features request gets our
    /// answer, anything else (rumble, LEDs) is logged and ignored.
    pub fn handle_requests(&mut self) -> io::Result<()> {
        let mut buffer = [0u8; EVENT_SIZE];
        loop {
            match self.file.read(&mut buffer) {
                Ok(n) if n >= 4 => {
                    let kind = u32::from_ne_bytes([buffer[0], buffer[1], buffer[2], buffer[3]]);
                    // struct uhid_output_req: 4096 bytes of data, then its real
                    // length as a u16.
                    if kind == UHID_OUTPUT {
                        let data = &buffer[4..4 + DATA_MAX];
                        let size = u16::from_ne_bytes([buffer[4 + DATA_MAX], buffer[5 + DATA_MAX]]) as usize;
                        let data = &data[..size.min(DATA_MAX)];
                        if is_features_request(data) {
                            let reply = self.features;
                            self.send_data(&reply)?;
                        } else {
                            log::debug!("ignoring an output report of {size} bytes");
                        }
                    }
                }
                // A message too short to have a type: nothing more to read.
                Ok(_) => return Ok(()),
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => return Ok(()),
                Err(e) => return Err(e),
            }
        }
    }
}
```

### What I did not test, and you should

I confirmed that the device appears, that its events follow my real pad, and that the sizes and offsets are right. I did **not** check it with SDL's `testcontroller` or with Steam, which is the real proof that "a game would recognise it as an Xbox pad". The chapter 3 payload says it should.

### Task: ask SDL

Install a tool that uses SDL's gamepad database (`sdl2-jstest`, `sdl-jstest`, or `testcontroller` built from the SDL source tree) and see what it calls the virtual pad. Which letters does it draw on the face buttons? If it says "Xbox 360" and draws A B X Y, the one byte `0x3F` in chapter 3 is doing its job.

<details>
<summary>If it does not</summary>

Check in this order: (1) is it SDL 3? SInput support is newer than SDL 2. (2) can your user read the `event` and `hidraw` files of the new device? The udev rule in chapter 6 gives that. (3) does `watch` on the virtual device show the right events at all? If (3) is fine and the others are not, the fault is on the SDL side.

</details>

### Big Task: rumble

Games can send *output* reports that ask for vibration. We ignore them (`log::debug!("ignoring an output report")`). Decode one from the SInput page, forward it to the real pad's evdev file as a `FF_RUMBLE` effect, and work out how to make that testable without a motor.

## The chapter in brief

- **Sleep until something happens.** `epoll` tells you which file woke you; attach a number to each and decode it on the way back.
- Test the real system calls with files you can control: a timer and a pipe. A timer you forget to acknowledge turns the loop into a spin, and `EINTR` is not a failure.
- Give each device a **slot** with a stable number, so unplugging and re-plugging has somewhere to go.
- `/dev/uhid` turns a file write into a device, and the **descriptor** is the contract: test it against the report you build.
- Spell the kernel's structs with `repr(C, packed)` and check their size at **compile time**. Seeing the device in `/proc/bus/input/devices` is a fine check, but it is not a game accepting it.

**Next:** [Chapter 6](./06-unplug-and-plug-back-in.md). What happens when somebody pulls the cable?
