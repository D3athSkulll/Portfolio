---
title: "7. A Window to Watch It"
---

So far everything we have done has been judged by numbers in a terminal, which is a fine way to check a report and a poor way to feel what a controller does. In this chapter the program gets a **window**: a picture of a pad, in which buttons light up, sticks move a dot and triggers fill a bar, all driven by the *virtual* controller, so you see what a game would see.

It also catches a bug that all the tests in the world missed. You will see.

## Step 11: move the engine out of `main`

> **Commit 11: Move The Engine Out Of main.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/62ac13b90e0fc50e501bf6c3ba8f2f0356b0f136).

A window wants the main thread. The remapper wants a loop that runs forever. They must live on different threads and share what the window needs to draw. Before we add anything, one tidy-up step, with no change in behaviour: take the loop out of `main` and put it into `remapper::run`, which also fills in a shared **`View`**:

```rust src/remapper.rs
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

`main` shrinks to reading the command line. This is a **commit of its own**, and I would encourage you to do the same: a refactor that changes nothing, in a commit that says so, is a commit you can trust when you bisect later. The test is that `cargo run -- configs/xbox-style.json` behaves exactly as before.

### Task: why a separate View?

Why does the window not just share the `ControllerState` the loop uses?

<details>
<summary>Solution</summary>

Two reasons. The state *forgets the gyro after each report* (chapter 4's `clear_motion`): a window that looked at it once every sixteen milliseconds would miss nearly every movement, so the view *adds up* the motion between looks. And the loop must never wait for the window. The view is a small copy, published at the end of each tick, behind a lock that is only held for a moment. The window can be slow, or minimised, or stuck, and the remapper does not notice.

</details>

## Step 12: the window

> **Commit 12: A Window To Watch It.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/17c9c44e6c95501ffa9c27dec8857602ae18fd2a).

The window library is **egui** (through `eframe`), an "immediate mode" toolkit: you do not build a tree of widgets and keep it, you *draw the whole picture again every frame* from your current data. For a window that exists to mirror fast changing state, that is exactly the shape we want. Add `eframe`; it is a big dependency (the first build takes a minute or two, and `Cargo.lock` grows by a few thousand lines in this commit) and needs a Rust that is new enough, 1.95 at the time of writing.

A new command: `gamepad-remapper gui <config.json>`. It spawns the remapper on its own thread, and gives the shared view to the window on the main one.

**Assignment.** `src/gui.rs` with a `show(view, names)` function that opens the window, and a `draw_pad` that paints the controller from a `ControllerState`: a rounded rectangle for each button, filled when pressed; a ring and a dot for each stick; a vertical bar for each trigger; a small square for the gyro with a dot that jumps when you turn the pad; and a green or red dot beside the name of each device in the config.

Most of that is drawing, and drawing is hard to test and easy to judge: **look at it**. But three little calculations hide inside it, and *those* can be tested, so pull them out as plain functions first:

```rust src/gui.rs
/// Where the dot goes inside a stick's ring, for a stick at (x, y).
pub fn stick_offset(x: i32, y: i32, radius: f32) -> Vec2

/// How much of a trigger's bar to fill, from 0.0 to 1.0.
pub fn trigger_fill(value: i32) -> f32

/// Where the gyro dot jumps to, given how far the pad has turned.
fn gyro_kick(yaw: i64, pitch: i64) -> Vec2
```

and tests such as these:

```rust src/gui.rs
#[test]
fn a_centred_stick_leaves_the_dot_in_the_middle()
#[test]
fn a_full_stick_reaches_the_edge_and_no_further()
#[test]
fn triggers_fill_from_nothing_to_all()
#[test]
fn a_small_gyro_nudge_is_small_and_a_huge_one_is_capped()
```

The word to notice is **"and no further"**. A dot that leaves its ring when the stick reads a little past full scale looks broken, so the function clamps.

<details>
<summary>Solution: the two simple ones</summary>

```rust src/gui.rs
pub fn stick_offset(x: i32, y: i32, radius: f32) -> Vec2 {
    let scale = |v: i32| (v as f32 / 32767.0).clamp(-1.0, 1.0) * radius;
    Vec2::new(scale(x), scale(y))
}

pub fn trigger_fill(value: i32) -> f32 {
    (value as f32 / 32767.0).clamp(0.0, 1.0)
}
```

The gyro is the same idea with a cap, and with a drift back to the middle: keep the kick in the window state, and each frame move it a fraction of the way home, so a turn shows as a flick and not as a position.

</details>

### Look: it works on the real pad

```bash
cargo run -- gui configs/xbox-style.json
```

![The window while I hold the right bumper on the real Kreo pad](./images/gui-real-rb.png)

That is my Kreo pad. The green dot next to the device name is the "plugged in" light. I was holding the right bumper (**RB**, lit in blue). The sticks are at rest, the triggers empty, and the gyro dot is at the middle, since this pad has no gyro. Move a stick, and the dot follows; pull a trigger, and the bar fills; unplug the pad, and the dot turns red.

(The labels on the buttons are the Xbox letters: A, B, X, Y, LB, RB. They come from a `label()` method on `Button`, because this post is about an Xbox-style pad. Those names are *only* labels. The program still thinks in north, south, east and west.)

### Big Task: a gamepad for the other families

`label()` gives Xbox letters. Add a `FaceStyle` argument so that the same window can draw a PlayStation layout (✕ ○ □ △), reading the style from the config. Where do you get the symbols from? What if the font in egui does not have them?

## Step 13: the bug the window found

> **Commit 13: Put X And Y Back.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/9c01fdf982c4c6b27092da4469416828e13c8b95).

I pressed **X** on the pad, expecting the *left* button of the diamond to light up. The **top** one lit. I pressed **Y**, expecting the top, and the left lit. They were swapped.

No test could have told me. The config had been written by pressing the buttons and reading the names, and the names were right. The pad's driver (`xpad`) reports the physical **X** (the left button) as `BTN_X`, and the kernel header says:

```c /usr/include/linux/input-event-codes.h
#define BTN_X    BTN_NORTH
#define BTN_Y    BTN_WEST
```

So *by the kernel's own words* the left button of an Xbox pad is called **north**. That is a historical accident: the names were chosen for a layout where X was at the top. In chapter 4 we said "south is at the bottom, and that is the name the kernel uses". True for the bottom. For the other three, the kernel's names follow the *letters*, and the *positions* are a separate matter.

For a remapper whose job is to say "the button in this place on the pad is this place on the virtual pad", the config must *swap* them: `BTN_NORTH` maps to our **west**, `BTN_WEST` to our **north**. The GameSir config in the repository already had that swap, for the same reason, and I had forgotten to copy it.

The fix is two lines in `configs/xbox-style.json`. The part worth doing properly is the **test** that makes sure nobody undoes it by tidying:

```rust src/config.rs
#[test]
fn on_an_xbox_pad_btn_north_is_the_left_button() {
    // The xpad driver calls the left button "X", and the kernel defines
    // BTN_X as BTN_NORTH even though X sits on the west side of the pad.
    // So a config that wants the physical layout has to swap them.
    let config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
    let button_for = |code: u16| config.inputs[0].keys.iter().find(|k| k.code == code).unwrap().button;
    assert_eq!(button_for(0x133), Button::West, "BTN_NORTH, pressed by X");
    assert_eq!(button_for(0x134), Button::North, "BTN_WEST, pressed by Y");
}
```

The failure message is the useful part: when this test fails in a year, it tells the person exactly which two buttons and why, instead of "assertion failed".

### Task: the lesson, in your own words

Chapter 2 said unit tests and a real consumer find different bugs. List which bugs in this project **only a test** would have found, and which **only a human with a pad** could. Which was this one?

<details>
<summary>Solution</summary>

Only a test: the `copy_text` leftover bytes (chapter 5), the swapped digits in an ioctl number (chapter 4), an off by one in the token. Only a human with the real thing: the hot-plug permission order (chapter 6), and this one. Here the code did exactly what the config said, and the config said what the *kernel* said; the mistake was in what a word *means*. A test written from the same understanding as the code has the same blind spot, and the window turned an assumption into a picture.

</details>

### Try it

```bash
cargo test
cargo run -- gui configs/xbox-style.json      # press X, then Y: the left, then the top button lights
```

48 tests pass after step 13.

Commits: `11 Move The Engine Out Of main`, `12 A Window To Watch It`, `13 Put X And Y Back`.


## The chapter in brief

- Move the loop into a function and give it a small shared **view**. The window never gets in the loop's way.
- In an immediate mode GUI you draw everything again each frame. Put the little calculations in plain functions and test them.
- The kernel's `BTN_NORTH` on an Xbox pad is the **left** button. Names are not positions.
- Write the test for a bug the *moment* you understand it, with the explanation in the failure message.

**Next:** [Chapter 8](./08-remap-in-the-window.md). Fixing a config by editing JSON is for programmers. Let the window do it: click a button, press a key.
