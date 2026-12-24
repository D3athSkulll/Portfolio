---
title: "9. Looking Back: Writing It Down, What Was Tested, and Where Next"
---

The tool is finished. This last chapter is short, and I would not skip it: write down what you learned for the next person, say plainly what was and was not checked, see how each chapter's idea was used by the next, and look at where the project could go.

## Write it down

The final commit changes no code. The README gets a section for the `gui` command, click to learn, Save and Reset, and, most usefully, for the two things that cost me time.

### Assignment 17: Document The Window

Here is the assignment:

- Add a **The window** section to `README.md`: the `gui` command, click a button then press a key, Esc to cancel, Save config, Reset.
- Add a **Things that tripped me up** section with two entries: the kernel calling the left face button "north" on Xbox pads, and the triggers resting at the bottom of the SInput scale.
- Add (or check) a **Permissions** section for someone who has never heard of uhid: name `/dev/uhid` and the pad's event file, give the one-off `setfacl` command, then the udev rule.
- Hint: a README is the place for a surprise that is true for *everyone*. A commit message is for a surprise that was true for *one change*. The first is kept up to date, and the second never changes, which is exactly what each is good at.

### Check your work

Ask someone who has not read this post to follow the Quick start with your pad. Where they stop, the README is missing a sentence. Commit it as `17 Document The Window`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/fd2a1a312e40209214289c2174af166378d836fb">Code review: 17 Document The Window</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/fd2a1a312e40209214289c2174af166378d836fb.patch">Patch for step 17</a>
</div>

### Code review

The section on the traps is short enough to be read at a glance, and that is the point:

```markdown README.md
## Things that tripped me up

* The Linux Xbox driver reports the physical **X** button as `BTN_X`, which the kernel
  defines as `BTN_NORTH`, so by name the left button is "north". The Xbox config swaps
  them so X and Y end up where they are printed on the pad.
* A trigger rests at the *bottom* of the scale in the SInput report, not the middle.
```

## The finished project, tested

![cargo test at the end of the project](./images/term-cargo-test.png)

*Sixty one tests, and none of them needs a gamepad.*

![The test count after each of the 17 steps, from none to 61](./images/gp-tests.gif)

*Every commit was built and tested on its own; this is the count at each one.*

Together they pin down the byte layouts (chapter 3), the config reader and its error messages (chapter 2), the event mapping (chapter 4), the event loop and the structs we spelled out for the kernel (chapter 5), hot-plug (chapter 6), the small maths of the window and the X and Y swap (chapter 7), and the learn, save and reset paths (chapter 8). I built and tested every one of the seventeen commits on its own, and each passes: 0, 8, 18, 24, 27, 33, 37, 42, 43, 43, 43, 47, 48, 54, 57, 61, 61 tests, in order.

## What I checked, and what I did not

It is easy to say "it works". Here is what each kind of check covered, so you know what to trust.

**Checked by tests, with no hardware:** every byte of the input report and the features answer; that the descriptor and the report agree on size; that config typos are named; that the ioctl numbers equal the C macros'; that a timer and a pipe wake the event loop; that learning, saving and resetting change the config as described.

**Checked by hand on the real Kreo pad (an Xbox 360 style pad):** `watch` shows the real codes; the 64 byte report changes as buttons, the d-pad and the triggers move; the virtual pad appears in `/proc/bus/input/devices` and its events follow the real pad's; unplugging and re-plugging the cable reconnects; the window shows the pad and found the X and Y swap; learn, save and reset all worked in the window.

**Checked with the fake pad:** hot plug on demand, several times in a row, and the stuck button after learning.

**Not checked:**

- **A real game or SDL's `testcontroller` reading the virtual pad.** I confirmed the device exists and carries the right events, but did not watch SDL or Steam recognise it as an Xbox pad. The chapter 5 Task is yours.
- **The gyroscope with real hardware.** I have no pad with a gyro, so the gyro paths are covered by tests (a mouse moving right turns the gyro; the gyro dot has its own small tests) and not by a device.
- **A keyboard and mouse merged into the pad on real hardware.** The config format and the tests cover it, and I did not run a real keyboard and mouse into the virtual pad.
- **Rumble and LEDs**, which we do not implement.
- **Other distributions, other pads, and Windows or macOS.** Everything ran on one Arch machine with one pad, and the program uses Linux-only kernel interfaces (evdev, uhid, epoll, inotify and uinput).

A list like this is not a confession. It is a to-do list, in the order I would do it.

## Looking back

Each chapter left the next one something to stand on:

- **Chapter 1** drew the picture: a translation on each side and a plain data structure in the middle. Everything after it is one of those three things.
- **Chapter 2** made the middle: `ControllerState`, one scale per axis. Chapter 3 reads it to make bytes, chapter 4 writes to it from events, and chapter 7 draws it.
- **Chapter 3** made the bytes testable by keeping them pure. Chapter 5's descriptor walker is the same test habit pointed at the other end.
- **Chapter 4** made `Mapping` a thing you can test with made-up events, and passed the *capability* to ask a range. Chapter 8's `reload` rebuilds exactly that object.
- **Chapter 5** gave every device a **slot**. Chapter 6's hot-plug puts a device back in the same slot, and chapter 8's reset matches devices to the config by that position.
- **Chapter 6** taught that a real cable finds what a fake one cannot. Chapter 7's X and Y swap is the same lesson from the other side.
- **Chapter 7** gave the engine a shared `View`. Chapter 8 uses it as the channel for "learn this button", "save" and "reset".

The key words, if you want to look any of them up again:

- **evdev**: the kernel's common language for input devices, read as 24 byte events (type, code, value).
- **HID report descriptor**: the table of contents a device sends to say how to read its reports.
- **SInput**: an open gamepad layout (64 byte input report, 24 byte features answer) that SDL understands.
- **uhid / uinput**: files you write to in order to *create* a HID device or an input device from a program.
- **epoll**: wait on many files at once and be told which is ready.
- **inotify**: ask the kernel to tell you when files in a directory appear or change.
- **ioctl**: "ask this driver something", with a request number packed from four fields.
- **grab** (`EVIOCGRAB`): take a device exclusively, so nobody else sees its events.
- **slot**: a stable position for a device in the program, empty while it is unplugged.
- **round trip test**: write, read back, and require that nothing changed.

## Where to go next

Improvements, from easier to harder. Each says what, why, where in the code, and the trap.

### Easier

- **A `deadzone` per axis.** *Why:* worn sticks drift. *Where:* `Mapping::translate` in `src/input_device.rs` (chapter 4's Big Task). *Trap:* apply it before stretching, or the centre of a 0 to 255 stick moves.
- **Swap instead of drop in `assign_key`.** *Why:* today teaching B a key leaves the button that had it with nothing. *Where:* `Config::assign_key` in `src/config.rs`. *Trap:* the key may have been on a different device than the button's old key.
- **PlayStation labels in the window.** *Why:* the program already knows the face style. *Where:* `Button::label` in `src/state.rs` and the drawing in `src/gui.rs`. *Trap:* the default egui font may lack the symbols.

### Medium

- **Remap axes in the window as well as buttons.** Learn a stick by moving it. *Why:* it is the same idea as step 14 for the other half of the config. *Where:* a sibling of `assign_key`, and `learn_key` in `src/remapper.rs`. *Trap:* a stick at rest still wiggles a little, so wait for a *large* movement, and learn the range of an axis from the device and not from the first value.
- **A test that runs SDL against the fake pad.** *Why:* it would turn the biggest "not checked" above into a regression test. *Where:* a script around `examples/fake_pad.rs` and `testcontroller`. *Trap:* timing. Wait for the device to appear instead of sleeping.
- **Several profiles.** One config per game, and a key to switch. *Where:* `remapper::run`, which already owns the config and can rebuild every device's tables. *Trap:* a button held while the profile changes (chapter 8's lesson again).

### Harder

- **Rumble.** Forward a game's output report to the real pad's force feedback. *Where:* `VirtualPad::handle_requests` in `src/uhid.rs`, which today ignores everything but the features question. *Trap:* it needs a write path to the real device, and a test that does not need a motor.
- **A 3D model of the pad that turns with the gyro,** with quaternions to keep rotations honest. *Where:* a second window beside `src/gui.rs`, fed by the `yaw` and `pitch` in `View`. *Trap:* adding small rotations as angles drifts, so keep an orientation and rotate it.
- **Other operating systems.** The pure parts (config, state, bytes, tests) are portable. The device layer is not: reading pads and creating the virtual one need a different backend on each system. *Where:* everything outside `state.rs`, `config.rs`, `sinput.rs` and `codes.rs`. *Trap:* creating a virtual gamepad on Windows needs a driver that the user installs, and that is a bigger decision than the code.

## Credits

The device layout and the report descriptor come from the open SInput protocol by [Handheld Legend](https://docs.handheldlegend.com/s/sinput). The Rust code in this repository, the tests and the window are my own work, and any mistakes in them are mine. For another take on the same problem, there is an earlier gamepad remapper written in Zig, [sphaerophoria/gamepad-remapper](https://github.com/sphaerophoria/gamepad-remapper).

The finished code is at [Popocatepetll/gamepad-remapper-rs](https://github.com/Popocatepetll/gamepad-remapper-rs), MIT licensed. Thank you for reading.
