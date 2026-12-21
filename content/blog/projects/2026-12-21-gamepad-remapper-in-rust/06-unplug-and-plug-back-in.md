---
title: "6. Unplug, Plug Back In, and a Fake Pad"
---

A remapper that has to be restarted whenever a cable wiggles is a remapper you stop using. Controllers get unplugged. Batteries die. A laptop sleeps and the USB bus comes back with different numbers. In this chapter the program learns to cope, and then, because testing that with a real cable in your hand is tedious, we build a pad out of software so we can unplug it on demand.

## Step 9: noticing that something changed

> **Commit 09: Unplug And Plug Back In.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/a703cf1109f5638189866cc31de9683c72d9ecc5).

Chapter 5 already handles the *loss*: a read fails, the slot becomes empty. What is missing is the *return*. We could poll ("is it back yet?") on a timer, which would work and be a little silly. The kernel has a better offer, **inotify**: you name a directory, and it tells you when files in it appear or change.

**Assignment.** `src/watcher.rs`: a `DeviceWatcher` you build from the list of device paths, with an `fd()` to register with the event loop (as `Source::Inotify`) and a `changed() -> bool` that drains the pending news and says whether there was any.

Notice what it does *not* do: it does not say **what** changed. Parsing inotify records is fiddly and we do not need to. The answer to any news is the same, *try to open every empty slot*, and an open that fails is cheap. A simple, blunt rule that cannot be wrong beats a precise one that could.

### The test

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

The last line matters. It is the same hazard as chapter 5's timer: if reading the news does not *use it up*, the loop wakes forever.

<details>
<summary>Hint: what to watch</summary>

`inotify_init1(IN_NONBLOCK | IN_CLOEXEC)` gives you the file; `inotify_add_watch(fd, dir, IN_CREATE | IN_MOVED_TO | IN_ATTRIB)` watches one directory. Watch the directory *each* source lives in. `changed` is a loop of `read` into a 4 KiB buffer until it returns 0 or an error (nothing left), noting whether it got anything.

</details>

In `main`, when the watcher wakes the loop, go through the slots, and for each empty one try `InputDevice::open` again and register it. When it works, say `connected …`.

### The bug that only a real cable finds

My first version watched exactly what I thought mattered: the directory of the by-id path (`/dev/input/by-id`). I tested it with the fake pad (below), and it worked. Then I tried it on the real Kreo pad. The log said *lost* when I pulled the cable, and when I plugged it back the program saw the new file appear and tried to open it, and **the open failed** with "permission denied". Only a later retry worked.

The cause is in the order udev does things. It creates the device node `/dev/input/eventN`, and then, a moment later, grants your user permission (that is what the `uaccess` tag does). The `by-id` name is a **symlink** to that node, and it appears *first*, so we try too early. When the permission is finally granted, the change happens on `/dev/input/eventN` (an `IN_ATTRIB` event), and we were not watching that directory, so nobody woke us.

The fix is the line you will find in the code: also watch `/dev/input` itself. Any change there, or in the source's own directory, means "retry". The whole thing is five lines, and it took an actual cable to find it. With the fix, the real pad was lost when I pulled the cable and connected again about seven seconds later, when I plugged it back, with no restart and no errors in between.

### Task: when is a blunt rule wrong?

Our "retry everything on any news" rule would be wrong in one situation. What is it, and what would you do?

<details>
<summary>Solution</summary>

If opening has a **side effect that hurts** when repeated, for instance if opening a pad *grabbed* it and a half-open pad stayed grabbed on failure. Ours does not: a failed `open` does nothing, and a successful one is what we want. Another case is a bus that sends news *constantly* (a noisy `/dev/input` on a machine with many devices), where retrying on every wake-up would cost something. Then you would add a short delay (batch the retries), but only after measuring. Today the blunt rule is simple, cannot miss a case, and costs one failed `open` per empty slot per wake-up.

</details>

## Step 10: a pad made of software

> **Commit 10: A Fake Pad, Docs And A udev Rule.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/d7a165771090866fab2e16fdc3627fc524de7e95).

To test hot-plug without pulling cables, and to let a reader **without a gamepad** follow along, we write a fake pad. It is an *example*, a second small program in `examples/fake_pad.rs` that you run with `cargo run --example fake_pad`, and it is not part of the remapper.

It uses `/dev/uinput`, the sibling of `/dev/uhid`: write the description of an input device to it (name, which keys, which axes with which ranges) and the kernel makes the device. Ours is Xbox-style, with the same eleven keys and eight axes as `configs/xbox-style.json`, and a loop that taps A and sweeps the left stick and the left trigger. It also makes a **symlink** to the new device (`/tmp/fakepads/pad`), just as udev makes the by-id names, and **vanishes after N seconds** if you give it a number. That one detail is what makes unplugging a thing you can do from a script.

The ioctl numbers use the same `const fn` as chapter 4, with the letter `'U'` in place of `'E'`. Look at `examples/fake_pad.rs` for the rest. It is a straightforward program to read, and a good one to write yourself if you want practice.

### Look: unplug on demand

```bash
# terminal 1: the remapper, pointed at the fake pad
cargo run -- configs/fake-pad.json

# terminal 2: a pad that disappears after 5 seconds
cargo run --example fake_pad -- /tmp/fakepads/pad 5
```

(The fake pad needs permission for `/dev/uinput`. The same `setfacl` trick as in chapter 5 works: `sudo setfacl -m u:$USER:rw /dev/uinput`.)

![The remapper's log while the fake pad comes and goes](./images/term-hotplug.png)

What you should see in terminal 1 (the picture above is my run) is: **not connected yet** (the fake pad does not exist when the remapper starts, and that is fine); **connected** a second after you start the fake pad; **lost** after five seconds; and, if you run the fake pad again, **connected** again. Run the fake pad a few times in a row: each time it is the same slot coming back.

## Docs and a udev rule

The last part of this step is the least exciting and the most useful to the next person: a README with a quick start, and a one line rule so that nobody has to run `sudo` for `/dev/uhid`:

```text /etc/udev/rules.d/70-gamepad-remapper.rules
KERNEL=="uhid", SUBSYSTEM=="misc", TAG+="uaccess"
```

Copy it to `/etc/udev/rules.d/70-gamepad-remapper.rules`, run `sudo udevadm control --reload` and `sudo udevadm trigger`, and every logged-in desktop user may create virtual HID devices. `uaccess` is the same mechanism that lets you read your own pad; it hands a device to *whoever is sitting at the computer* and takes it away again at log out. That is why it is better than `chmod 666`, or adding yourself to a group forever.

### Big Task: a second fake pad

Make the fake pad take a *name* argument so that you can run two at once, add a second entry in a config for it, and watch both slots come and go independently. (The test you want: unplug slot 0 while slot 1 holds a button down, and the button must stay down.)

### Try it

```bash
cargo test
```

43 tests pass at step 09 and 43 at step 10 (the fake pad is an example, not a library, so it adds none; its checking is the live run above).

Commit as `09 Unplug And Plug Back In` and `10 A Fake Pad, Docs And A udev Rule`.


## The chapter in brief

- Ask the kernel to tell you (**inotify**) instead of polling for a device to come back.
- Do not parse the news if the answer is always the same. *Any change means try again*.
- Watch more than you think: udev grants permission on the device node, not on the by-id name.
- A **fake device** (`uinput`) lets tests unplug on a schedule, and lets a reader with no pad follow the whole post.
- `uaccess` is the tidy way to give a desktop user a device.

**Next:** [Chapter 7](./07-a-window-to-watch-it.md). We have a working remapper that you can only see through the log. Time for a window.
