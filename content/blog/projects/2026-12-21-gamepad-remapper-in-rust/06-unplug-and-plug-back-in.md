---
title: "6. Unplug, Plug Back In, and a Fake Pad: inotify and uinput"
---

A remapper that has to be restarted whenever a cable wiggles is a remapper you stop using. Controllers get unplugged. Batteries die. A laptop sleeps and the USB bus comes back with different numbers. In this chapter the program learns to cope with that. Then, because testing it with a cable in your hand is tedious (and because a reader without a gamepad should still be able to follow), we build a pad out of software that we can unplug on demand.

## Noticing that something came back

Chapter 5 already handles the *loss*: a read fails, the slot becomes empty. What is missing is the *return*. We could poll ("is it back yet?") on a timer, which would work and be a little silly. The kernel has a better offer, **inotify**: you name a directory, and it tells you when files in it appear or change.

Notice what the watcher does *not* do: it does not say **what** changed. Parsing inotify records is fiddly, and we do not need to. The answer to any news is the same, *try to open every empty slot*, and a failed open is cheap. A simple, blunt rule that cannot miss a case beats a precise one that might.

One trap carries over from chapter 5: reading the news must *use it up*, or the loop wakes for ever.

### Assignment 9: Unplug And Plug Back In

Here is the assignment:

- Create `src/watcher.rs` with `DeviceWatcher::new(sources)`, which creates a non-blocking inotify file and watches `/dev/input` and the directory of every source path (without duplicates) for `IN_CREATE | IN_MOVED_TO | IN_ATTRIB`.
- A directory that cannot be watched gets a `log::warn!`, and must not stop the program.
- Add `fd()` to register with the event loop as `Source::Inotify`, and `changed() -> bool`, which drains everything pending and says whether there was any.
- In `main`, when the watcher wakes the loop and `changed()` is true, go through the slots, and for every empty one try `InputDevice::open` again, register it, and log `connected <source>`. A failed open is not an error here: log it as `not connected yet` and go on.
- Write the test below first.
- Hint: `inotify_init1(IN_NONBLOCK | IN_CLOEXEC)` gives the file, and `inotify_add_watch(fd, dir, mask)` watches one directory. `changed` is a loop of `read` into a 4 KiB buffer until it returns 0 or an error.

A directory in `/tmp` stands in for `/dev/input`:

```rust src/watcher.rs
    #[test]
    fn creating_a_file_in_a_watched_directory_is_noticed() {
        let dir = std::env::temp_dir().join(format!("pad-watch-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("pad");
        let watcher = DeviceWatcher::new([source.to_str().unwrap()]).unwrap();

        assert!(!watcher.changed(), "quiet to begin with");
        std::fs::write(&source, b"").unwrap();
        assert!(watcher.changed());
        assert!(!watcher.changed(), "the news is used up once read");
        std::fs::remove_dir_all(&dir).unwrap();
    }
```

The last assertion is the "use it up" trap again.

### The bug that only a real cable finds

My first version watched exactly what I thought mattered: the directory of the by-id path (`/dev/input/by-id`). I tested it with the fake pad (below), and it worked. Then I tried it on the real Kreo pad. The log said *lost* when I pulled the cable, and when I plugged it back the program saw the new file appear and tried to open it, and **the open failed** with "permission denied". Only a later retry worked.

The cause is the order udev does things in. It creates the device node `/dev/input/eventN`, and then, a moment later, grants your user permission (that is what the `uaccess` tag does). The `by-id` name is a **symlink** to that node, and it appears *first*, so we try too early. When the permission is finally granted, the change happens on `/dev/input/eventN` (an `IN_ATTRIB` event), and we were not watching that directory, so nobody woke us.

The fix is the line you will find in `DeviceWatcher::new`: also watch `/dev/input` itself. Any change there, or in the source's own directory, means "retry". It is five lines, and it took an actual cable to find. With it, the real pad was lost when I pulled the cable and connected again about seven seconds later when I plugged it back, with no restart and no errors in between.

![A device slot moves between connected, lost and retry, and inotify says when to retry](./images/hotplug.svg)

*The idea of the chapter: a slot is never "gone", it is only waiting for its file to come back.*

### Check your work

```bash
cargo test
```

43 tests pass. The live check needs a device you can unplug, which is the next assignment. Commit this step as `09 Unplug And Plug Back In`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/cd7bcce94f9081e2f9ce4e41a0837c075adcf167">Code review: 09 Unplug And Plug Back In</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/cd7bcce94f9081e2f9ce4e41a0837c075adcf167.patch">Patch for step 9</a>
</div>

### Code review

The watcher is small. Look at which directories it adds and why `/dev/input` is always one of them:

```rust src/watcher.rs
impl DeviceWatcher {
    /// Watch `/dev/input` and the directory of every path in `sources`
    /// (usually `/dev/input/by-id`, where the stable names live).
    pub fn new<'a>(sources: impl IntoIterator<Item = &'a str>) -> io::Result<DeviceWatcher> {
        let fd = unsafe { libc::inotify_init1(libc::IN_NONBLOCK | libc::IN_CLOEXEC) };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: inotify_init1 just gave us this descriptor.
        let fd = unsafe { OwnedFd::from_raw_fd(fd) };

        let mut dirs: Vec<&Path> = vec![Path::new("/dev/input")];
        for source in sources {
            if let Some(dir) = Path::new(source).parent() {
                if !dirs.contains(&dir) {
                    dirs.push(dir);
                }
            }
        }
        for dir in dirs {
            let c_dir = CString::new(dir.as_os_str().as_bytes()).map_err(io::Error::other)?;
            let wd = unsafe { libc::inotify_add_watch(fd.as_raw_fd(), c_dir.as_ptr(), WATCH_FOR) };
            if wd < 0 {
                log::warn!("cannot watch {}: {}", dir.display(), io::Error::last_os_error());
            }
        }
        Ok(DeviceWatcher { fd })
    }

    pub fn fd(&self) -> RawFd {
        self.fd.as_raw_fd()
    }

    /// Has anything changed since last time? Reads and throws away the news
    /// so that the file stops being "readable" until the next change.
    pub fn changed(&self) -> bool {
        let mut buffer = [0u8; 4096];
        let mut any = false;
        loop {
            let n = unsafe { libc::read(self.fd.as_raw_fd(), buffer.as_mut_ptr().cast(), buffer.len()) };
            if n <= 0 {
                return any;
            }
            any = true;
        }
    }
}
```

In `main`, the only new arm in the loop is the one that reacts to the news. It is at the end of the `match`, right after `Source::Uhid`:

```rust src/main.rs
                Source::Inotify => {
                    if watcher.changed() {
                        connect_missing(&config, &mut devices, &event_loop)?;
                    }
                }
```

and `connect_missing` is the blunt rule itself: skip what is connected, retry the rest.

```rust src/main.rs
/// Try again to open every device that is not connected yet.
fn connect_missing(config: &Config, devices: &mut [Option<InputDevice>], event_loop: &EventLoop) -> Result<()> {
    for (slot, input) in config.inputs.iter().enumerate() {
        if devices[slot].is_some() {
            continue;
        }
        match InputDevice::open(input) {
            Ok(device) => {
                event_loop.register(device.fd(), Source::Input(slot))?;
                log::info!("connected {}", input.source);
                devices[slot] = Some(device);
            }
            Err(e) => log::debug!("{} is not ready: {e:#}", input.source),
        }
    }
    Ok(())
}
```

### Task: when is a blunt rule wrong?

"Retry everything on any news" would be wrong in one situation. What is it, and what would you do?

<details>
<summary>Solution</summary>

If opening has a **side effect that hurts** when repeated, for instance if a failed open left a device grabbed. Ours does not: a failed `open` does nothing, and a successful one is what we want. Another case is a bus that sends news *constantly* (a noisy `/dev/input` on a machine with many devices), where retrying on every wake-up would cost something. Then you would batch the retries with a short delay, but only after measuring. Today the blunt rule is simple, cannot miss a case, and costs one failed `open` per empty slot per wake-up.

</details>

## A pad made of software

To test hot-plug without pulling cables, and to let a reader **without a gamepad** follow along, we write a fake pad. It is an *example*, a second small program in `examples/fake_pad.rs` that you run with `cargo run --example fake_pad`, and it is not part of the remapper.

It uses `/dev/uinput`, the sibling of `/dev/uhid`. You write the description of an input device to it (name, which keys, which axes with which ranges) and the kernel makes the device. Ours is Xbox-style, with the same keys and axes as `configs/xbox-style.json`, and it taps A and sweeps the left stick and the left trigger. Two details make it useful for testing:

- It makes a **symlink** to the new device (`/tmp/fakepads/pad`), the way udev makes the by-id names, so the config can point at a stable path.
- Given a number of seconds, it **vanishes** after that long. That one detail is what turns unplugging into something you can do from a script.

Its ioctl numbers use the same `const fn` as chapter 4, with the letter `'U'` in place of `'E'`.

### Assignment 10: A Fake Pad, Docs And A udev Rule

Here is the assignment:

- Write `examples/fake_pad.rs`: `cargo run --example fake_pad -- /tmp/fakepads/pad [seconds]` creates an Xbox-style pad through `/dev/uinput`, links the symlink to its event node, and keeps tapping A and sweeping the left stick and left trigger until Ctrl-C, or until the number of seconds is up.
- Add `configs/fake-pad.json`, the Xbox-style config with `source` set to `/tmp/fakepads/pad`.
- Add `udev/70-gamepad-remapper.rules` with one rule that gives the desktop user `/dev/uhid` (see below).
- Write a `README.md` with a quick start, so that nobody has to read a chat log to run the program.
- Hint: the fake pad needs permission for `/dev/uinput`. The same trick as in chapter 5 works: `sudo setfacl -m u:$USER:rw /dev/uinput`.

### Check your work

```bash
# terminal 1: the remapper, pointed at the fake pad
cargo run -- configs/fake-pad.json

# terminal 2: a pad that disappears after 5 seconds
cargo run --example fake_pad -- /tmp/fakepads/pad 5
```

![The remapper's log while the fake pad comes and goes](./images/term-hotplug.png)

*My run: not connected, connected, lost, connected again, lost again.*

What you should see in terminal 1 is: **not connected yet** (the fake pad does not exist when the remapper starts, and that is fine); **connected** a second after the fake pad starts; **lost** after five seconds; and, if you run the fake pad again, **connected** again. Run it a few times in a row: each time it is the same slot coming back. Commit it as `10 A Fake Pad, Docs And A udev Rule`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/aef720534aaa0f2102f369bbc596bd536733450b">Code review: 10 A Fake Pad, Docs And A udev Rule</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/aef720534aaa0f2102f369bbc596bd536733450b.patch">Patch for step 10</a>
</div>

### Code review

The fake pad begins by saying which keys and axes an Xbox 360 pad has, and with which ranges. The order of `KEYS` is the order used by `configs/xbox-style.json`:

```rust examples/fake_pad.rs
/// The keys an Xbox 360 pad has, in the order used by configs/xbox-style.json.
const KEYS: [u16; 11] = [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13a, 0x13b, 0x13c, 0x13d, 0x13e];

/// (axis code, minimum, maximum), as the Xbox 360 pad reports them.
const AXES: [(u16, i32, i32); 8] = [
    (0, -32768, 32767),  // ABS_X
    (1, -32768, 32767),  // ABS_Y
    (2, 0, 255),         // ABS_Z, the left trigger
    (3, -32768, 32767),  // ABS_RX
    (4, -32768, 32767),  // ABS_RY
    (5, 0, 255),         // ABS_RZ, the right trigger
    (0x10, -1, 1),       // ABS_HAT0X
    (0x11, -1, 1),       // ABS_HAT0Y
];
```

The udev rule, and why it is better than `chmod 666`: `uaccess` hands a device to *whoever is sitting at the computer* and takes it away again at log out.

```text udev/70-gamepad-remapper.rules
# Let the person sitting at the computer create virtual HID devices,
# so gamepad-remapper does not need to run as root.
KERNEL=="uhid", SUBSYSTEM=="misc", TAG+="uaccess"
```

Copy it to `/etc/udev/rules.d/`, run `sudo udevadm control --reload` and `sudo udevadm trigger`, and every logged-in desktop user may create virtual HID devices.

### Big Task: a second fake pad

Make the fake pad take a *name* argument so you can run two at once, add a second entry to a config for it, and watch both slots come and go independently. The test you want: unplug slot 0 while slot 1 holds a button down, and the button must stay down.

## The chapter in brief

- Ask the kernel to tell you (**inotify**) instead of polling for a device to come back, and do not parse the news if the answer is always the same.
- Watch more than you think: udev grants permission on the device node, not on the by-id name.
- A **fake device** (`uinput`) lets a test unplug on a schedule, and lets a reader with no pad follow the whole post.
- `uaccess` is the tidy way to give a desktop user a device.

**Next:** [Chapter 7](./07-a-window-to-watch-it.md). The remapper works, and you can only see it through a log. Time for a window.
