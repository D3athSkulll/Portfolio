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

### Threads, Arc and Mutex in one program

Three pieces of `std` carry this whole step:

- `std::thread::spawn(move || { ... })` runs the closure on a new thread. `move` makes the closure *own* what it uses, because the new thread may outlive the function that started it.
- `Mutex<T>` guards a value so that only one thread at a time can touch it. `lock()` waits for its turn and returns a guard, and the lock is let go when the guard goes out of scope. You do not unlock by hand, so you cannot forget to.
- `Arc<T>` is a shared owner. `Arc::clone` makes another handle to the *same* value, so both threads can hold it, and the value is freed when the last handle goes.

`Arc<Mutex<View>>` is all three together: one `View`, owned by both threads, touched by one at a time. Here is the reason the view *adds up* motion, as a program you can run. An "engine" thread turns a pretend gyro by one step every millisecond. A "window" thread looks every 16 milliseconds, like a 60 Hz screen, once at the last step only and once at the sum:

```rust src/main.rs
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

/// What the engine leaves for the window.
#[derive(Default)]
struct View {
    last_step: i64, // only the latest movement, like the state after clear_motion
    added_up: i64,  // every movement since the window last looked
}

fn main() {
    let view = Arc::new(Mutex::new(View::default()));
    let for_engine = Arc::clone(&view);

    // The engine: every millisecond the "gyro" turns by 1, for 200 ms.
    let engine = thread::spawn(move || {
        for _ in 0..200 {
            {
                let mut v = for_engine.lock().unwrap();
                v.last_step = 1;
                v.added_up += 1;
            } // the lock is let go here, at the end of the block
            thread::sleep(Duration::from_millis(1));
        }
    });

    // The window: looks every 16 ms, like a 60 Hz screen.
    let (mut seen_last, mut seen_added) = (0, 0);
    for _ in 0..13 {
        thread::sleep(Duration::from_millis(16));
        let mut v = view.lock().unwrap();
        seen_last += v.last_step;
        seen_added += v.added_up;
        v.added_up = 0; // taken, so start counting again
    }
    engine.join().unwrap();
    let rest = view.lock().unwrap().added_up;
    println!("the gyro turned 200 steps");
    println!("looking at the last step only, the window saw {seen_last}");
    println!("adding up between looks, it saw {seen_added} (+{rest} still waiting)");
}
```

```text
the gyro turned 200 steps
looking at the last step only, the window saw 13
adding up between looks, it saw 179 (+21 still waiting)
```

(Your numbers will differ a little, because sleeping is never exact. The 13 will not.) A window that only looks at the latest movement sees one step in sixteen and draws a gyro that barely moves. One that adds up sees all of it. Notice also the inner `{ }` block in the engine. It makes the guard drop *before* the sleep, so the lock is held for a few nanoseconds, not a millisecond. Holding a lock while you sleep, or while you draw, is the mistake that makes one thread wait for the other.

Why must the *window* have the main thread, rather than the engine? Because the windowing library refuses otherwise. `eframe` opens its window through `winit`, and on Linux winit stops with "Initializing the event loop outside of the main thread is a significant cross-platform compatibility hazard" unless you build it with a special option. The engine does not care which thread it runs on, so it moves.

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
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/ec7c2b11da15dda867e37f74aac9d0ac8dcf996c">Code review: 11 Move The Engine Out Of main</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/ec7c2b11da15dda867e37f74aac9d0ac8dcf996c.patch">Patch for step 11</a>
</div>

### Code review

The view is small, and its comments say why each field exists:

```rust src/remapper.rs
/// What the engine and the window share. The engine writes the controller's state
/// and the messages, the window writes what the user clicked (learning, save, reset).
#[derive(Default)]
pub struct View {
    pub state: ControllerState,
    // The gyro added up since the start, so the window can draw where it points. The
    // state itself only holds movement since the last report.
    pub yaw: i64,
    pub pitch: i64,
    // One entry per config input: is that device plugged in right now?
    pub connected: Vec<bool>,
}
```

and `publish` is the only place that writes to it:

```rust src/remapper.rs
/// Copy what the window needs into the View. The lock is held only for the copy.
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

### Immediate mode, in one small window

Most window toolkits are **retained**: you create a button object once, keep it, and register a callback that runs when it is clicked. egui is **immediate**: once per frame, egui calls *your* function, and your function describes the whole window again from your current data. A button is drawn and asked "were you clicked?" in the same line. Here is a complete egui program, a counter and a dot, using the `eframe` version this project uses (`cargo add eframe@0.38`):

```rust src/main.rs
use eframe::egui;

struct Counter {
    presses: u32,
}

impl eframe::App for Counter {
    // Called for every frame. Nothing from the last frame is kept: we describe the whole window again.
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::CentralPanel::default().show(ui, |ui| {
            ui.label(format!("pressed {} times", self.presses));
            // The button is drawn *and* asked "were you clicked?" in the same line.
            if ui.button("Press me").clicked() {
                self.presses += 1;
            }
            // Draw on the rest of the panel: a dot that moves right with each press.
            let (_, painter) = ui.allocate_painter(ui.available_size(), egui::Sense::hover());
            let area = painter.clip_rect();
            let x = area.left() + 20.0 + 15.0 * (self.presses % 20) as f32;
            painter.circle_filled(egui::pos2(x, area.center().y), 10.0, egui::Color32::from_rgb(109, 40, 217));
        });
    }
}

fn main() -> eframe::Result {
    eframe::run_native(
        "counter",
        eframe::NativeOptions::default(),
        Box::new(|_cc| Ok(Box::new(Counter { presses: 0 }))),
    )
}
```

Click the button and the label and the dot both move. There is no "update the label" code: the next frame simply describes a different window. For us this is ideal, because our data, the shared `View`, changes a thousand times a second by itself, and an immediate-mode window shows it without any bookkeeping.

The same program shows the three parts of the window in this step:

- **Widgets** (`ui.label`, `ui.button`) for text and the Save and Reset buttons.
- **A painter** (`allocate_painter`) for shapes: `rect_filled`, `circle_filled`, `circle_stroke`. Positions are `Pos2` in pixels, with **y growing downwards**, and offsets are `Vec2`.
- **Asking for the next frame.** egui only redraws when something happens *in the window*, like a mouse move or a click. Our pad changes without the window knowing, so `ui.ctx().request_repaint()` at the end says "draw again as soon as you can".

### Assignment 12: A Window To Watch It

Here is the assignment:

- Add `eframe` to `Cargo.toml` and create `src/gui.rs` with `pub fn show(view, names) -> eframe::Result`.
- Add a `gui` command to `main`: `gamepad-remapper gui <config.json>`, with the usage message `gamepad-remapper gui <config.json>` if the path is missing. The remapper runs on its own thread, and if it fails the program prints `Error: …` and exits.
- Draw the controller from a `ControllerState`: a rounded rectangle for each button, filled when pressed; a ring and a dot for each stick; a vertical bar for each trigger; a small square for the gyro with a dot that jumps when you turn the pad and drifts back; and, beside each device in the config, a green dot if it is plugged in and a red one if it is not.
- Write `stick_offset(x, y, radius) -> Vec2`, `trigger_fill(value) -> f32` and `gyro_kick(yaw, pitch) -> Vec2` as plain functions, with the four tests below.
- The window shows the Xbox letters (A, B, X, Y, LB, RB). Those come from a `label()` method on `Button`, and they are *only* labels: the program still thinks in north, south, east and west.
- Hint: everything is placed as a fraction of the window's area, so it scales with the window.

```rust src/gui.rs
    /// A centred stick draws its dot in the middle.
    #[test]
    fn a_centred_stick_leaves_the_dot_in_the_middle() {
        assert_eq!(stick_offset(0, 0, 50.0), Vec2::ZERO);
    }

    /// A full stick reaches the edge of its ring, and a value beyond the scale
    /// stops there.
    #[test]
    fn a_full_stick_reaches_the_edge_and_no_further() {
        assert_eq!(stick_offset(32767, -32767, 50.0), Vec2::new(50.0, -50.0));
        assert_eq!(stick_offset(99999, 0, 50.0).x, 50.0);
    }

    /// Triggers fill from empty to full, about half at half pressure, and never go
    /// negative.
    #[test]
    fn triggers_fill_from_nothing_to_all() {
        assert_eq!(trigger_fill(0), 0.0);
        assert_eq!(trigger_fill(32767), 1.0);
        assert!((trigger_fill(16384) - 0.5).abs() < 0.01);
        assert_eq!(trigger_fill(-5), 0.0, "never a negative bar");
    }

    /// A small turn moves the dot about a pixel, a huge one is capped.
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
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/1353a1f0a7771e04ceb1b0af1b7bc70b7c9f8c36">Code review: 12 A Window To Watch It</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/1353a1f0a7771e04ceb1b0af1b7bc70b7c9f8c36.patch">Patch for step 12</a>
</div>

### Code review

The three calculations are what is worth reading. The first two scale a reading to the picture and clamp:

```rust src/gui.rs
/// How far to draw a stick's dot from its centre. The value is clamped, so a
/// reading off the scale stays inside the circle.
pub fn stick_offset(x: i32, y: i32, radius: f32) -> Vec2 {
    let scale = |v: i32| (v as f32 / 32767.0).clamp(-1.0, 1.0) * radius;
    Vec2::new(scale(x), scale(y))
}

/// How full to draw a trigger's bar, from 0 to 1. Never negative, never over full.
pub fn trigger_fill(value: i32) -> f32 {
    (value as f32 / 32767.0).clamp(0.0, 1.0)
}

/// How far one frame's gyro movement pushes the dot, capped so a hard turn cannot
/// throw it out of its box.
fn gyro_kick(yaw: i64, pitch: i64) -> Vec2 {
    let scale = |v: i64| (v as f32 / 800.0).clamp(-40.0, 40.0);
    Vec2::new(scale(yaw), scale(pitch))
}
```

How the window and the remapper share the program is in `main`: the engine goes on its own thread, the window takes the main one. This is the end of `main`, from the `if !show_window` check:

```rust src/main.rs
    // Without a window, the engine runs on this thread until it stops.
    if !show_window {
        return remapper::run(config, None);
    }

    // With a window, the engine runs on its own thread and the window on this one:
    // most systems want windows on the main thread.
    let names = config.inputs.iter().map(|i| short_name(&i.source)).collect();
    // The View is how the two threads talk. Each gets its own handle to it.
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
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/40eb9e2f04bc244a3317460b531d50cadefc7e40">Code review: 13 Put X And Y Back</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/40eb9e2f04bc244a3317460b531d50cadefc7e40.patch">Patch for step 13</a>
</div>

### Code review

The fix is two lines in the config. The part worth doing properly is the **test**, with the reason written next to it (the comment tagged `(13.1)` in the repository) and in the failure messages, so that when it fails in a year it tells the person exactly which buttons and why, instead of "assertion failed":

```rust src/config.rs
    /// The xpad driver reports the X button as BTN_X, which the kernel defines as
    /// BTN_NORTH. The Xbox config swaps north and west so X and Y end up where they are
    /// printed.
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
