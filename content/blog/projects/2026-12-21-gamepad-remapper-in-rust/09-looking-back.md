---
title: "9. Looking Back"
---

The tool is finished. This last chapter is short, and it is the one I would not skip: write down what you learned for the next person, say plainly what was and was not checked, and look at where it could go.

## Step 17: write it down

> **Commit 17: Document The Window.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/360aeae6bdb0c0f15be1c18b44ff50f0aec29d18).

The final commit changes no code. The README now covers the `gui` command, click to learn, Save and Reset, and, most usefully, the two things that cost me time:

```markdown README.md
## Things that tripped me up

* The Linux Xbox driver reports the physical **X** button as `BTN_X`, which the kernel
  defines as `BTN_NORTH`, so by name the left button is "north". The Xbox config swaps
  them so X and Y end up where they are printed on the pad.
* A trigger rests at the *bottom* of the scale in the SInput report, not the middle.
```

A README is the place for a surprise that is true for everyone. A commit message is for a surprise that was true for *one change*. The first is kept up to date, and the second never changes, and that is exactly what each is good at.

### Task: your README

Write the README section **"Permissions"** for someone who has never heard of uhid. It should name the two files (`/dev/uhid`, and the pad's event file), give the one-off `setfacl` command, and then the udev rule for the permanent fix. Then run it past someone who has not read this post.

## The finished project, tested

![cargo test at the end of the project](./images/term-cargo-test.png)

61 tests, none of which need a gamepad. Together they pin down the byte layouts (chapter 3), the config reader and its error messages (chapter 2), the event mapping (chapter 4), the event loop and the structs we spelled out for the kernel (chapter 5), hot-plug (chapter 6), the little maths of the window and the X and Y swap (chapter 7), and the learn, save and reset paths (chapter 8).

## What I checked, and what I did not

It is easy to say "it works". Here is what each kind of check actually covered, so you know what to trust.

**Checked by tests, with no hardware:** every byte of the input report and the features answer; that the descriptor and the report agree on size; that config typos are named; that the ioctl numbers equal the C macros'; that a timer and a pipe wake the event loop; that learning, saving and resetting change the config as described.

**Checked by hand on the real Kreo pad (an Xbox 360 style pad):** `watch` shows the real codes; the 64 byte report changes as buttons, the d-pad and the triggers move; the virtual pad appears in `/proc/bus/input/devices` and its events follow the real pad's; unplugging and re-plugging the cable reconnects; the window shows the pad, found the X and Y swap, and learn, save and reset all worked in the window with the real pad.

**Checked with the fake pad:** hot plug on demand, several times in a row, and the stuck button after learning.

**Not checked, and said so:**

- **A real game or SDL's `testcontroller` reading the virtual pad.** I confirmed the device exists and carries the right events, but did not watch SDL or Steam recognise it as an Xbox pad. The chapter 5 Task is yours to do.
- **The gyroscope with real hardware.** I have no pad or phone with a gyro, so the gyro paths are covered by tests (a mouse moving right turns the gyro; the gyro dot has its own small tests), and not by a real device.
- **Keyboard and mouse merged into the pad on real hardware.** The config format and the tests cover it. I did not run a real keyboard and mouse into the virtual pad.
- **Rumble and LEDs**, which we do not implement.
- **Other distros and other pads.** All of this ran on one Arch machine with one pad.

A list like this is not a confession. It is a to-do list, in the order I would do it.

## Where to go next

- **Look at it in 3D.** A 3D model of the pad that turns with the gyro, with quaternions to keep rotations honest, would be a fine next window. We have a gyro axis and a window, and that is most of the way to it.
- **Remap axes in the window as well as buttons.** Learn a stick by moving it. `assign_key` has a sibling waiting to be written.
- **A gyro from a mouse that is not a mouse.** Use a phone's sensors or a second device and map them to `yaw_diff`.
- **SDL's `testcontroller` as a test.** A script that runs the remapper and the fake pad and asserts what SDL reports. That would turn the biggest "not checked" above into a regression test.
- **Rumble.** Forward the game's output reports to the real pad's force-feedback.
- **Several profiles.** One config per game, and a key to switch.

## The whole thing in brief

- **Pure functions for bytes, thin code for devices.** Test the first heavily and look at the second with your own eyes.
- **Work the expected bytes out by hand, and write them in the test first.**
- **Test the real system calls** with files you can control (a pipe, a timer, a temp directory).
- **A real device finds what a test cannot** (the udev order, the X and Y names), and **a test finds what a person never would** (a copy that assumed zeros).
- **Commit in small steps that each build and pass**, with a message that says what you saw. Seventeen of them are in the repository, and you can check out any one and run its tests.

## Credits

The device layout and the report descriptor come from the open SInput protocol by [Handheld Legend](https://docs.handheldlegend.com/s/sinput). The Rust code in this repository, the tests and the window are my own work, and any mistakes in them are mine. For other takes on the same problem, there is an earlier gamepad remapper written in Zig, [sphaerophoria/gamepad-remapper](https://github.com/sphaerophoria/gamepad-remapper).

The finished code is at [Popocatepetll/gamepad-remapper-rs](https://github.com/Popocatepetll/gamepad-remapper-rs), MIT licensed. Thank you for reading.
