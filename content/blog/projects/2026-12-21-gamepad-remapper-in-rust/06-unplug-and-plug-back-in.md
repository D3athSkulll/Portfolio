---
title: "6. Unplug, Plug Back In, and a Fake Pad: inotify and uinput"
---

A remapper that has to be restarted whenever a cable wiggles is a remapper you stop using. Controllers get unplugged. Batteries die. A laptop sleeps and the USB bus comes back with different numbers. In this chapter the program learns to cope with that. Then, because testing it with a cable in your hand is tedious (and because a reader without a gamepad should still be able to follow), we build a pad out of software that we can unplug on demand.

## Noticing that something came back

Chapter 5 already handles the *loss*: a read fails, the slot becomes empty. What is missing is the *return*. We could poll ("is it back yet?") on a timer, which would work and be a little silly. The kernel has a better offer, **inotify**: you name a directory, and it tells you when files in it appear or change.

Notice what the watcher does *not* do: it does not say **what** changed. Parsing inotify records is fiddly, and we do not need to. The answer to any news is the same, *try to open every empty slot*, and a failed open is cheap. A simple, blunt rule that cannot miss a case beats a precise one that might.

One trap carries over from chapter 5: reading the news must *use it up*, or the loop wakes for ever.

### What inotify hands you

inotify is three calls and one record:

```c /usr/include/sys/inotify.h
extern int inotify_init1 (int __flags) __THROW;
extern int inotify_add_watch (int __fd, const char *__name, uint32_t __mask)
  __THROW;
```

`inotify_init1` gives you a file. `inotify_add_watch` adds a directory to it, with a mask of the kinds of change you want to hear about. From then on, the file becomes readable whenever something matching happens, and `read` hands you records of this shape:

```c /usr/include/sys/inotify.h
struct inotify_event
{
  int wd;		/* Watch descriptor.  */
  uint32_t mask;	/* Watch mask.  */
  uint32_t cookie;	/* Cookie to synchronize two events.  */
  uint32_t len;		/* Length (including NULs) of name.  */
  char name __flexarr;	/* Name.  */
};
```

Unlike an evdev record, this one has no fixed size: 16 bytes of header, then `len` bytes of file name. Because it is just a file, it goes into the epoll list from chapter 5 like any other, as `Source::Inotify`.

We ask for three kinds of change:

- `IN_CREATE`: a file appeared in the directory.
- `IN_MOVED_TO`: a file was renamed into it. udev makes some links by creating them under a temporary name and renaming them into place.
- `IN_ATTRIB`: a file's owner or permissions changed.

The last one looks odd for a hot-plug watcher, and it is the subject of a bug story later in this chapter. You can watch the order of news yourself. This program does what udev does for a new pad: it creates a file, then changes its permissions. It uses the `libc` crate (`cargo add libc`):

```rust src/main.rs
use std::ffi::CString;
use std::os::unix::fs::PermissionsExt;

fn main() {
    let dir = std::env::temp_dir().join("inotify-peek");
    std::fs::create_dir_all(&dir).unwrap();

    let fd = unsafe { libc::inotify_init1(libc::IN_NONBLOCK) };
    let c_dir = CString::new(dir.to_str().unwrap()).unwrap();
    let mask = libc::IN_CREATE | libc::IN_MOVED_TO | libc::IN_ATTRIB;
    unsafe { libc::inotify_add_watch(fd, c_dir.as_ptr(), mask) };

    // Do what udev does for a new pad: make the node, then change who may read it.
    let node = dir.join("event99");
    std::fs::write(&node, b"").unwrap();
    std::fs::set_permissions(&node, std::fs::Permissions::from_mode(0o660)).unwrap();

    let mut buffer = [0u8; 4096];
    let n = unsafe { libc::read(fd, buffer.as_mut_ptr().cast(), buffer.len()) };
    println!("one read gave {n} bytes");
    let mut at = 0;
    while at < n as usize {
        // Each record: wd (4), mask (4), cookie (4), len (4), then `len` bytes of name.
        let field = |i: usize| u32::from_ne_bytes(buffer[at + i..at + i + 4].try_into().unwrap());
        let (mask, len) = (field(4), field(12) as usize);
        let name = String::from_utf8_lossy(&buffer[at + 16..at + 16 + len]);
        let what = match mask {
            libc::IN_CREATE => "IN_CREATE",
            libc::IN_ATTRIB => "IN_ATTRIB",
            libc::IN_MOVED_TO => "IN_MOVED_TO",
            _ => "other",
        };
        println!("  {what:<11} {:?}  (record of {} bytes)", name.trim_end_matches('\0'), 16 + len);
        at += 16 + len;
    }
    let again = unsafe { libc::read(fd, buffer.as_mut_ptr().cast(), buffer.len()) };
    println!("read again: {again} ({})", std::io::Error::last_os_error());
    std::fs::remove_dir_all(&dir).unwrap();
}
```

```text
one read gave 64 bytes
  IN_CREATE   "event99"  (record of 32 bytes)
  IN_ATTRIB   "event99"  (record of 32 bytes)
read again: -1 (Resource temporarily unavailable (os error 11))
```

Three things to take from the output. Two changes arrived in **one** read, so a reader must expect several records at once. The file appeared *before* it could be read by the right people, and that is exactly the order a real pad's node goes through. And the second read found nothing: reading **used up** the news, which is what keeps epoll from waking us for ever. Our watcher keeps that last property and throws the rest away, because, as said above, any news gets the same answer.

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
    /// A new file next to a configured path is noticed once, and the news is gone
    /// after reading.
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
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/674c5b8660f82125e6a55f41cc0ebf60d2f67e04">Code review: 09 Unplug And Plug Back In</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/674c5b8660f82125e6a55f41cc0ebf60d2f67e04.patch">Patch for step 9</a>
</div>

### Code review

The watcher is small. Look at which directories it adds and why `/dev/input` is always one of them:

```rust src/watcher.rs
impl DeviceWatcher {
    /// Watch the directory of every device path in the config, and /dev/input itself.
    pub fn new<'a>(sources: impl IntoIterator<Item = &'a str>) -> io::Result<DeviceWatcher> {
        // SAFETY: inotify_init1 takes only flags. Non-blocking, so changed() can read
        // until empty.
        let fd = unsafe { libc::inotify_init1(libc::IN_NONBLOCK | libc::IN_CLOEXEC) };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: the descriptor was just created and nothing else owns it.
        let fd = unsafe { OwnedFd::from_raw_fd(fd) };

        // /dev/input is always watched. udev gives us permission on the event node
        // there, not on the by-id link, and that permission change is the news that the
        // device can be opened.
        let mut dirs: Vec<&Path> = vec![Path::new("/dev/input")];
        for source in sources {
            if let Some(dir) = Path::new(source).parent() {
                // Several devices in one directory need only one watch.
                if !dirs.contains(&dir) {
                    dirs.push(dir);
                }
            }
        }
        for dir in dirs {
            // inotify wants a C string. A path with a zero byte in it cannot be one.
            let c_dir = CString::new(dir.as_os_str().as_bytes()).map_err(io::Error::other)?;
            // SAFETY: c_dir is a valid C string that lives until the call returns.
            let wd = unsafe { libc::inotify_add_watch(fd.as_raw_fd(), c_dir.as_ptr(), WATCH_FOR) };
            // A directory that does not exist yet is not fatal: the other watches
            // still work, so warn and carry on.
            if wd < 0 {
                log::warn!("cannot watch {}: {}", dir.display(), io::Error::last_os_error());
            }
        }
        Ok(DeviceWatcher { fd })
    }

    /// The file descriptor, to register with the event loop.
    pub fn fd(&self) -> RawFd {
        self.fd.as_raw_fd()
    }

    /// Did anything change since the last call? Reads and throws away all waiting
    /// notices: which file changed does not matter, because the remapper simply retries
    /// every missing device.
    pub fn changed(&self) -> bool {
        let mut buffer = [0u8; 4096];
        let mut any = false;
        loop {
            // SAFETY: we read at most buffer.len() bytes into a buffer that lives
            // for the whole call.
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
                    // Something changed in /dev/input: try to open every missing
                    // device.
                    if watcher.changed() {
                        connect_missing(&config, &mut devices, &event_loop)?;
                    }
                }
```

and `connect_missing` is the blunt rule itself: skip what is connected, retry the rest.

```rust src/main.rs
/// Try to open every device that is not connected. A failure is normal here (the file
/// may appear before we are allowed to open it), so it is only a debug message, and the
/// next change will try again.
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

### How uinput builds a device

Chapter 5 made a pad with `/dev/uhid`, at the **HID** level: we described the reports' bytes, and the kernel's HID drivers turned them into evdev events. `/dev/uinput` works one level up. We describe an **evdev** device directly ("I have these keys, and these axes with these ranges") and write `input_event` records, the same 24 byte records we have been reading since chapter 4. The pair matches the two doors of chapter 1: uhid is a fake for games that read HID, uinput is a fake for programs that read evdev, and our remapper reads evdev.

Creating one is a short conversation of ioctls with the letter `'U'`:

```c /usr/include/linux/uinput.h
#define UI_DEV_CREATE		_IO(UINPUT_IOCTL_BASE, 1)
#define UI_DEV_DESTROY		_IO(UINPUT_IOCTL_BASE, 2)
#define UI_DEV_SETUP _IOW(UINPUT_IOCTL_BASE, 3, struct uinput_setup)
#define UI_ABS_SETUP _IOW(UINPUT_IOCTL_BASE, 4, struct uinput_abs_setup)
#define UI_SET_EVBIT		_IOW(UINPUT_IOCTL_BASE, 100, int)
#define UI_SET_KEYBIT		_IOW(UINPUT_IOCTL_BASE, 101, int)
#define UI_SET_ABSBIT		_IOW(UINPUT_IOCTL_BASE, 103, int)
#define UI_GET_SYSNAME(len)	_IOC(_IOC_READ, UINPUT_IOCTL_BASE, 44, len)
```

In order:

1. `UI_SET_EVBIT(EV_KEY)` and `UI_SET_EVBIT(EV_ABS)`: "this device has keys and absolute axes".
2. `UI_SET_KEYBIT(code)` once per key, and `UI_SET_ABSBIT(code)` once per axis: which ones.
3. `UI_ABS_SETUP` once per axis, with its range. This is the same `input_absinfo` that chapter 4 *read* with `EVIOCGABS`, now *written*:

   ```c /usr/include/linux/uinput.h
   struct uinput_abs_setup {
   	__u16  code; /* axis code */
   	/* __u16 filler; */
   	struct input_absinfo absinfo;
   };
   ```

   Note the commented-out filler. C pads the struct so that `absinfo` starts at a 4 byte boundary. Our `#[repr(C)]` copy pads it the same way, and that is why, unlike chapter 5's uhid structs, this one must **not** be `packed`.
4. `UI_DEV_SETUP` with the name and the vendor and product numbers, then `UI_DEV_CREATE`. The device now exists, and a new `/dev/input/eventN` appears.
5. `UI_GET_SYSNAME` says which `inputN` it became under `/sys/devices/virtual/input/`. The `eventN` inside that directory is the node to link to.

After that, pressing a button is two writes to the uinput file: an `EV_KEY` record with the code and the value 1, then an `EV_SYN` record that closes the bundle. You have been reading the same records since chapter 4.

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
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/9d6cb1519300306c6a6615e2e3efa14e2fb6139c">Code review: 10 A Fake Pad, Docs And A udev Rule</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/9d6cb1519300306c6a6615e2e3efa14e2fb6139c.patch">Patch for step 10</a>
</div>

### Code review

The fake pad begins by saying which keys and axes an Xbox 360 pad has, and with which ranges. The order of `KEYS` is the order used by `configs/xbox-style.json`:

```rust examples/fake_pad.rs
/// The buttons an Xbox 360 pad reports: A, B, X, Y, the bumpers, select, start, mode
/// and the two stick clicks.
const KEYS: [u16; 11] = [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13a, 0x13b, 0x13c, 0x13d, 0x13e];

/// Every axis the fake pad claims, with the range a real Xbox 360 pad reports.
const AXES: [(u16, i32, i32); 8] = [
    (0, -32768, 32767), // ABS_X, left stick x
    (1, -32768, 32767), // ABS_Y, left stick y
    (2, 0, 255), // ABS_Z, left trigger
    (3, -32768, 32767), // ABS_RX, right stick x
    (4, -32768, 32767), // ABS_RY, right stick y
    (5, 0, 255), // ABS_RZ, right trigger
    (0x10, -1, 1), // ABS_HAT0X, d-pad left and right
    (0x11, -1, 1), // ABS_HAT0Y, d-pad up and down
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
