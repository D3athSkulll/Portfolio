---
title: "7. A Window to Watch It: egui, and a Bug the Tests Missed"
---

So far everything has been judged by numbers in a terminal, which is a fine way to check a report and a poor way to feel what a controller does. In this chapter the program gets a **window**: a picture of a pad, in which buttons light up, sticks move a dot and triggers fill a bar, all driven by the *virtual* controller, so you see what a game would see.

It also finds a bug that all the tests so far missed. You will see.

## Two threads and a shared picture

A window wants the main thread. The remapper wants a loop that runs for ever. They have to live on different threads and share what the window needs to draw. Before adding anything, there is one tidy-up, with no change in behaviour: take the loop out of `main` and put it in `remapper::run`, which also fills in a shared **`View`**. `main` shrinks to reading the command line.

Why a separate `View`, and not the `ControllerState` the loop already has? Two reasons:

- The state *forgets the gyro after every report* (`clear_motion`, chapter 2). A window that looked once every sixteen milliseconds would miss nearly every movement, so the view *adds up* the motion between looks.
- The loop must never wait for the window. The view is a small copy, published at the end of each tick behind a lock that is held for a moment. The window can be slow, or minimised, or stuck, and the remapper does not notice.

### Assignment 11: Move The Engine Out Of main

Here is the assignment:

- Create `src/remapper.rs` and move the loop, `connect_missing` and the opening of the pad into `pub fn run(config, view: Option<SharedView>) -> Result<()>`.
- Add `struct View { state, yaw, pitch, connected }` and `type SharedView = Arc<Mutex<View>>`. `connected` has one flag per device in the config.
- After each timer tick, `publish` copies the state into the view when there is one, adds the gyro movement to `yaw` and `pitch`, and updates `connected`.
- `main` only reads the command line and calls `run`.
- Nothing may change for the user. This is a commit of its own on purpose: a refactor that changes nothing, in a commit that says so, is a commit you can trust when you bisect later.

### Check your work

```bash
cargo test
cargo run -- configs/xbox-style.json
```

43 tests pass and the program behaves exactly as before. Commit it as `11 Move The Engine Out Of main`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/a7f837924ee47fd58012e75ecdf750e64e6eafa0">Code review: 11 Move The Engine Out Of main</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/a7f837924ee47fd58012e75ecdf750e64e6eafa0.patch">Patch for step 11</a>
</div>

### Code review

The view is small, and its comments say why each field exists:

```rust src/remapper.rs
/// What a window can look at while the engine runs. The engine writes it
/// every millisecond, the window reads it whenever it draws a frame.
#[derive(Default)]
pub struct View {
    /// Buttons and axes as the pretend controller has them right now.
    pub state: ControllerState,
    /// How far the gyro has turned since the window last asked. The state
    /// itself forgets gyro movement after every report, so it adds up here.
    pub yaw: i64,
    pub pitch: i64,
    /// For each device in the config, is it plugged in?
    pub connected: Vec<bool>,
}
```

and `publish` is the only place that writes to it:

```rust src/remapper.rs
/// Copy what the window needs. Taking the lock is quick, and nothing else holds it for long.
fn publish(view: &SharedView, state: &ControllerState, devices: &[Option<InputDevice>]) {
    let mut view = view.lock().unwrap();
    view.state = state.clone();
    view.yaw += i64::from(state.axis(Axis::YawDiff));
    view.pitch += i64::from(state.axis(Axis::PitchDiff));
    view.connected = devices.iter().map(Option::is_some).collect();
}
```

## The window

The window library is **egui**, through `eframe`. It is "immediate mode": you do not build a tree of widgets and keep it, you *draw the whole picture again every frame* from your current data. For a window that exists to mirror fast changing state, that is exactly the shape we want. `eframe` is a big dependency (the first build takes a minute or two, and `Cargo.lock` grows by a few thousand lines in this commit) and needs a recent Rust, 1.95 at the time of writing.

A new command, `gamepad-remapper gui <config.json>`, spawns the remapper on its own thread and hands the shared view to the window on the main one.

Most of the window is drawing, and drawing is hard to test and easy to judge: **look at it**. But three little calculations hide inside it, and *those* can be tested, so pull them out as plain functions first: where a stick's dot goes inside its ring, how much of a trigger's bar to fill, and where the gyro's dot jumps when you turn the pad. One word to notice in their tests is **"and no further"**: a dot that leaves its ring when the stick reads slightly past full scale looks broken, so the functions clamp.

### Assignment 12: A Window To Watch It

Here is the assignment:

- Add `eframe` to `Cargo.toml` and create `src/gui.rs` with `pub fn show(view, names) -> eframe::Result`.
- Add a `gui` command to `main`: `gamepad-remapper gui <config.json>`, with the usage message `gamepad-remapper gui <config.json>` if the path is missing. The remapper runs on its own thread, and if it fails the program prints `Error: …` and exits.
- Draw the controller from a `ControllerState`: a rounded rectangle for each button, filled when pressed; a ring and a dot for each stick; a vertical bar for each trigger; a small square for the gyro with a dot that jumps when you turn the pad and drifts back; and, beside each device in the config, a green dot if it is plugged in and a red one if it is not.
- Write `stick_offset(x, y, radius) -> Vec2`, `trigger_fill(value) -> f32` and `gyro_kick(yaw, pitch) -> Vec2` as plain functions, with the four tests below.
- The window shows the Xbox letters (A, B, X, Y, LB, RB). Those come from a `label()` method on `Button`, and they are *only* labels: the program still thinks in north, south, east and west.
- Hint: everything is placed as a fraction of the window's area, so it scales with the window.

```rust src/gui.rs
    #[test]
    fn a_centred_stick_leaves_the_dot_in_the_middle() {
        assert_eq!(stick_offset(0, 0, 50.0), Vec2::ZERO);
    }

    #[test]
    fn a_full_stick_reaches_the_edge_and_no_further() {
        assert_eq!(stick_offset(32767, -32767, 50.0), Vec2::new(50.0, -50.0));
        assert_eq!(stick_offset(99999, 0, 50.0).x, 50.0);
    }

    #[test]
    fn triggers_fill_from_nothing_to_all() {
        assert_eq!(trigger_fill(0), 0.0);
        assert_eq!(trigger_fill(32767), 1.0);
        assert!((trigger_fill(16384) - 0.5).abs() < 0.01);
        assert_eq!(trigger_fill(-5), 0.0, "never a negative bar");
    }

    #[test]
    fn a_small_gyro_nudge_is_small_and_a_huge_one_is_capped() {
        assert!(gyro_kick(800, 0).x.abs() <= 1.01);
        assert_eq!(gyro_kick(10_000_000, 0).x, 40.0);
    }
```

### Check your work

```bash
cargo test
cargo run -- gui configs/xbox-style.json
```

47 tests pass and a window opens.

![The window while I hold the right bumper on the real Kreo pad](./images/gui-real-rb.png)

*My Kreo pad. The green dot beside the device name is the "plugged in" light, and I was holding the right bumper (RB, lit in blue).*

The sticks are at rest, the triggers empty, and the gyro dot sits in the middle, since this pad has no gyro. Move a stick and the dot follows, pull a trigger and the bar fills, unplug the pad and the dot turns red. Commit it as `12 A Window To Watch It`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/95ecd0c7c528b30f9756a3e5733a87c859cf8a96">Code review: 12 A Window To Watch It</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/95ecd0c7c528b30f9756a3e5733a87c859cf8a96.patch">Patch for step 12</a>
</div>

### Code review

The three calculations are what is worth reading. The first two scale a reading to the picture and clamp:

```rust src/gui.rs
/// Stick values run from -32767 to 32767. Turn one into how far, in pixels, the dot sits from the middle.
pub fn stick_offset(x: i32, y: i32, radius: f32) -> Vec2 {
    let scale = |v: i32| (v as f32 / 32767.0).clamp(-1.0, 1.0) * radius;
    Vec2::new(scale(x), scale(y))
}

/// A trigger goes from 0 (let go) to 32767 (all the way). Turn it into 0.0 to 1.0.
pub fn trigger_fill(value: i32) -> f32 {
    (value as f32 / 32767.0).clamp(0.0, 1.0)
}

/// How far a burst of gyro movement should push the dot.
fn gyro_kick(yaw: i64, pitch: i64) -> Vec2 {
    let scale = |v: i64| (v as f32 / 800.0).clamp(-40.0, 40.0);
    Vec2::new(scale(yaw), scale(pitch))
}
```

How the window and the remapper share the program is in `main`: the engine goes on its own thread, the window takes the main one. This is the end of `main`, from the `if !show_window` check:

```rust src/main.rs
    if !show_window {
        return remapper::run(config, None);
    }

    let names = config.inputs.iter().map(|i| short_name(&i.source)).collect();
    let view = Arc::new(Mutex::new(remapper::View::default()));
    let for_engine = Arc::clone(&view);
    std::thread::spawn(move || {
        if let Err(e) = remapper::run(config, Some(for_engine)) {
            eprintln!("Error: {e:#}");
            std::process::exit(1);
        }
    });
    gui::show(view, names).map_err(|e| anyhow::anyhow!("the window failed: {e}"))
}
```

### Big Task: a gamepad for the other families

`label()` gives Xbox letters. Add a `FaceStyle` argument so that the same window can draw a PlayStation layout, reading the style from the config. Where do the symbols come from, and what if the font in egui does not have them?

## The bug the window found

I pressed **X** on the pad, expecting the *left* button of the diamond to light up. The **top** one lit. I pressed **Y**, expecting the top, and the left lit. They were swapped.

No test could have told me. The config had been written by pressing the buttons and reading the names, and the names were right. The pad's driver (`xpad`) reports the physical **X**, the left button, as `BTN_X`, and the kernel header says:

```c /usr/include/linux/input-event-codes.h
#define BTN_X    BTN_NORTH
#define BTN_Y    BTN_WEST
```

So by the kernel's own words the left button of an Xbox pad is called **north**. That is a historical accident: the names were chosen for a layout where X was at the top. In chapter 2 we said "south is at the bottom, and that is the name the kernel uses". True for the bottom. For the other three, the kernel's names follow the *letters*, and the *positions* are a separate matter.

For a remapper whose job is to say "the button in this place on the pad is this place on the virtual pad", the config must *swap* them: `BTN_NORTH` maps to our **west**, `BTN_WEST` to our **north**. The GameSir config in the repository already had that swap, for the same reason, and I had forgotten to copy it.

### Assignment 13: Put X And Y Back

Here is the assignment:

- Swap the two entries in `configs/xbox-style.json` (and in `configs/fake-pad.json`): `["BTN_NORTH", "west"]` and `["BTN_WEST", "north"]`.
- Write a test that fails if anyone undoes it by tidying. Its failure message must say which two buttons and why.

### Check your work

```bash
cargo test
cargo run -- gui configs/xbox-style.json      # press X, then Y: the left, then the top button lights
```

48 tests pass. Commit it as `13 Put X And Y Back`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/3045837b2d03c09928f3a66bf73d18744fe69d34">Code review: 13 Put X And Y Back</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/3045837b2d03c09928f3a66bf73d18744fe69d34.patch">Patch for step 13</a>
</div>

### Code review

The fix is two lines in the config. The part worth doing properly is the **test**, with the reason written next to it (the comment tagged `(13.1)` in the repository) and in the failure messages, so that when it fails in a year it tells the person exactly which buttons and why, instead of "assertion failed":

```rust src/config.rs
    #[test]
    fn on_an_xbox_pad_btn_north_is_the_left_button() {
        let config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
        let button_for = |code: u16| config.inputs[0].keys.iter().find(|k| k.code == code).unwrap().button;
        assert_eq!(button_for(0x133), Button::West, "BTN_NORTH, pressed by X");
        assert_eq!(button_for(0x134), Button::North, "BTN_WEST, pressed by Y");
    }
```

### Task: which bugs does a test find?

List which bugs in this project **only a test** would have found, and which **only a person with the pad** could. Which was this one?

<details>
<summary>Solution</summary>

Only a test: the `copy_text` leftover bytes (chapter 5), the swapped digits in an ioctl number (chapter 4), an off-by-one in the epoll token. Only a person with the real thing: the hot-plug permission order (chapter 6), and this one. Here the code did exactly what the config said, and the config said what the *kernel* said; the mistake was in what a word *means*. A test written from the same understanding as the code has the same blind spot, and the window turned an assumption into a picture.

</details>

## The chapter in brief

- Move the loop into a function and give it a small shared **view**, so the window never gets in the loop's way.
- In an immediate mode GUI you draw everything again each frame. Put the little calculations in plain functions and test them.
- The kernel's `BTN_NORTH` on an Xbox pad is the **left** button. Names are not positions.
- Write the test for a bug the *moment* you understand it, with the explanation in the failure message.

**Next:** [Chapter 8](./08-remap-in-the-window.md). Fixing a config by editing JSON is for programmers. Let the window do it: click a button, press a key.
