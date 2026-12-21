---
title: "8. Remap in the Window"
---

Editing JSON to move a button is what programmers do. Everyone else would like to click the button they want to change, press the key they want it to be, and have it work. This chapter adds that to the window: **click, press, save, reset**. It also finishes the tool.

You will notice that very little of it is about drawing. Almost every step is a small, testable change to the *config*, and the window just asks for it. That is the payoff for the structure we have kept since chapter 2.

## Step 14: click a button, press the key you want

> **Commit 14: Click A Button, Press The Key You Want.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/165b6f3246092691bbb3fb278eed7d67a506fe8a).

The idea in one paragraph. Click a button in the picture: it gets an orange outline, and the window says *Press the key you want for B (East), or Esc to cancel*. The next key that goes down, on **any** device in the config, becomes that button. The message says what happened, using the common name next to the code:

![Waiting for a key: the window says what it is waiting for](./images/gui-learning.png)

I clicked **B** and pressed the pad's **X** button. The window answers:

![The new rule, named in plain words](./images/gui-learned.png)

*B (East) now follows BTN_NORTH (key 0x133).* Three names for one thing, and each is for a different reader: **B** is what is printed on the pad, **East** is the position (chapter 2), and **BTN_NORTH, 0x133** is what the kernel calls it and what the config file will say. (Chapter 7 explained why the pad's X is "north".)

### The config does the thinking

Do not put the rules in the window. Put them in `Config`, as one method, and test it with no window at all:

**Assignment.** In `src/config.rs`, `Config::assign_key(&mut self, slot, code, button)`. Two rules:

1. A **button has one home**: assigning `B` to a key removes whatever key was pressing `B` before.
2. A **key means one thing**: if the key was pressing something else, it no longer does.

Write the tests first. This is the sort of method where three different mistakes all pass a casual look.

```rust src/config.rs
#[test]
fn assigning_a_key_moves_the_button_to_it() {
    let mut config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
    // Let the right bumper (BTN_TR, 0x137) press South instead.
    config.assign_key(0, 0x137, Button::South);

    let keys = &config.inputs[0].keys;
    let south: Vec<u16> = keys.iter().filter(|k| k.button == Button::South).map(|k| k.code).collect();
    assert_eq!(south, [0x137], "South has exactly one key now, the new one");
    assert_eq!(keys.iter().filter(|k| k.code == 0x137).count(), 1, "a key means one thing");
    // The old South key (BTN_SOUTH, 0x130) is now unbound, and the right bumper too.
    assert!(!keys.iter().any(|k| k.code == 0x130));
    assert!(!keys.iter().any(|k| k.button == Button::RightBumper));
}

#[test]
fn assigning_the_same_key_again_changes_nothing() {
    let mut config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
    let before = config.inputs[0].keys.len();
    config.assign_key(0, 0x130, Button::South);
    assert_eq!(config.inputs[0].keys.len(), before);
}
```

Read the first test's comment: after the swap, the right bumper has **no key at all**. That is a choice, and the test says so. A friendlier design would swap the two. It is yours to improve (see the Big Task).

<details>
<summary>Solution</summary>

```rust src/config.rs
pub fn assign_key(&mut self, slot: usize, code: u16, button: Button) {
    for input in &mut self.inputs {
        input.keys.retain(|k| k.button != button);
    }
    self.inputs[slot].keys.retain(|k| k.code != code);
    self.inputs[slot].keys.push(KeyEntry { code, button });
}
```

Note the asymmetry: a *button* is removed from **every** device (it can only have one home in the whole config), but a *key code* is only removed from the device it came from. Key 0x130 on a keyboard is a different key from 0x130 on a pad.

</details>

### Names back from numbers

To say *BTN_NORTH* in the window, we need the lookup chapter 2 built, **backwards**: from a code to a name. `build.rs` already has the table, so it now also writes `key_name`, `abs_axis_name` and `rel_axis_name`. One subtlety: in the kernel header many names share a number (`BTN_SOUTH`, `BTN_A` and `BTN_GAMEPAD` are all 0x130), and going backwards has to pick one. The rule is "the **last** numeric definition wins", which gives `BTN_SOUTH` rather than `BTN_GAMEPAD`, the name we want to see in a file.

```rust src/codes.rs
#[test]
fn going_back_picks_the_most_specific_name() {
    assert_eq!(key_name(0x130), Some("BTN_SOUTH")); // not BTN_GAMEPAD, not BTN_A
    assert_eq!(key_name(0x133), Some("BTN_NORTH"));
    assert_eq!(key_name(0xffff), None);
}
```

(Put the changes to `build.rs` and `src/codes.rs` in this commit, because the window needs them. I first put them in the next commit and found out the hard way that the commit did not build. Every commit in the repository builds and passes its tests, and I checked each of them.)

### Plumbing, briefly

Three small things connect the click to the config, and each is only a few lines. `InputDevice` remembers the **last key that went down** (`last_key`). The window's `View` carries a `learning: Option<Button>`, which is *what the user clicked*. And in `remapper::run`, after polling a device, if `learning` is set and the device saw a key, call `assign_key`, rebuild that device's lookup tables (`device.reload(&config.inputs[slot])`), and clear `learning`. Esc clears it without assigning.

### The stuck button

Testing this live found a bug that no unit test I had written could have. I clicked **B**, pressed a key to teach it, and then **B stayed lit**. Forever, even with nothing held.

The reason is in the order of things: the key press that *triggered* the teaching had already been counted, under the **old** rules (it pressed the old button), when the learning began. Then the key was let go, and under the **new** rules the release went to **B**. So the old button never got its release, and B got a release without a press. Whichever way round, one button was left down.

The fix is blunt and right: after any rebinding, **let go of every button** (`ControllerState::release_all_buttons`). A held button across a change of rules has no sensible meaning. A game that sees every button release for a moment will carry on without noticing.

### Task: write down what you learned

Add a test for `release_all_buttons`. And explain, in one sentence for the commit message, *why* the stuck button happened. If you cannot, the fix will look arbitrary to the next reader.

<details>
<summary>Solution</summary>

```rust src/state.rs
#[test]
fn letting_go_of_everything_clears_every_button() {
    let mut state = ControllerState::new();
    state.set_button(Button::South, Dir::Down);
    state.set_button(Button::R5, Dir::Down);
    state.release_all_buttons();
    assert!(!state.is_pressed(Button::South) && !state.is_pressed(Button::R5));
}
```

And the sentence: *"The press that started the learning was counted under the old mapping, so its release went to the new button and the old one stayed down; after a rebind all buttons are let go."*

</details>

### Big Task: swap instead of drop

Change `assign_key` so that when you give `B` a key that was pressing `Y`, `Y` receives `B`'s old key instead of being left with none. Write the test first, then decide whether it is **better**: is it ever surprising to the user?

## Step 15: save what you learned

> **Commit 15: Save What You Learned.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/da162a9d8162a35d8344e4d0f4d1336bd46b7131).

The new mapping dies when the window closes. A **Save config** button writes it back to the file you started with. The config types have only been *read* so far (`Deserialize`). Now they must be *written*, and writing is not the same job as reading backwards: the file must go back to **kernel names** (not numbers), and the serial back to hex. That is why chapter 2's types use `try_from` for reading: its sibling, `into`, does the reverse.

```rust src/config.rs
#[derive(Serialize, Deserialize)]
#[serde(try_from = "(String, Button)", into = "(String, Button)")]
pub struct KeyEntry { ... }
```

Writing code is quick to write and easy to get *almost* right. Which is why the test that matters is a **round trip**:

```rust src/config.rs
#[test]
fn a_saved_config_reads_back_the_same() {
    for example in [EXAMPLE, include_str!("../configs/xbox-style.json")] {
        let config = Config::parse(example).unwrap();
        let written = serde_json::to_string_pretty(&config).unwrap();
        let again = Config::parse(&written).unwrap();
        assert_eq!(serde_json::to_string(&config).unwrap(), serde_json::to_string(&again).unwrap());
        assert_eq!(again.derive_features(), config.derive_features());
    }
}
```

Two details make the saved file a nice thing to own:

- **Write to a temporary name, then rename.** If the program crashes halfway through writing, a rename never leaves a half-written config; the old one is still there.
- **Keep the pairs on one line.** `serde_json::to_string_pretty` puts `["BTN_SOUTH", "south"]` on four lines, which is unreadable. A small `one_line_pairs` pass over the output puts them back, so the saved file still looks like the one you wrote by hand.

```rust src/config.rs
pub fn save(&self, path: impl AsRef<Path>) -> Result<()> {
    let path = path.as_ref();
    let text = one_line_pairs(&serde_json::to_string_pretty(self)?);
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, text + "\n").with_context(|| format!("cannot write {}", temporary.display()))?;
    fs::rename(&temporary, path).with_context(|| format!("cannot replace {}", path.display()))?;
    Ok(())
}
```

I clicked **Save config** on the real pad after teaching it, and the window said where it wrote the file:

![The window says where it saved](./images/gui-saved.png)

and the file looks like this (the end of the key list, where `BTN_TR` has become the south button because of my earlier experiment):

![The saved config, still hand-written looking](./images/term-saved-config.png)

### Task: the round trip, deliberately broken

Break `one_line_pairs` so that it joins a pair that contains a comma inside a string, such as a name `"a, b"`. Which test fails? Does the round trip catch it? If not, add a case that does.

<details>
<summary>Solution</summary>

The round trip catches it, but only if one of the examples **contains** such a string. The shipped configs do not, so the test would pass while the bug sat there. Add a third example with a source path containing `, `, or a unit test of `one_line_pairs` alone on `"[\n  \"a, b\",\n  \"c\"\n]"`. The general lesson: a round trip test is only as good as its examples, so put the nastiest string you can think of in one.

</details>

## Step 16: a reset button

> **Commit 16: A Reset Button.** [See exactly what this step changes on GitHub](https://github.com/Popocatepetll/gamepad-remapper-rs/commit/bb561051d5ca87b115f78a7bddd6a2ddbfd69f3d).

Experimenting is only comfortable if you can undo it. **Reset** forgets what you changed and reads the config file again, which brings back whatever was last saved, or the file you started with if you never saved. Then it rebuilds each open device's tables and lets go of all the buttons (the stuck button lesson again).

One thing to guard: devices are matched to the config **by position** (slot 0 is the first entry in `inputs`). If someone edited the file so that it now lists different devices, the slots would no longer line up. So Reset **refuses** and says so:

```rust src/remapper.rs
let fresh = match Config::load(path) {
    Ok(fresh) if fresh.same_devices(config) => fresh,
    Ok(_) => {
        view.message = "the file now lists other devices, restart to use it".to_string();
        return;
    }
    Err(e) => {
        view.message = format!("could not reset: {e:#}");
        return;
    }
};
```

The interesting part is the **test**, because there is no window and no pad in it. `reset_if_asked` takes plain arguments (the shared view, the config, a path, the devices, the state), so a test can make them up: write a temporary config, teach it something, ask for a reset, and check that the old key is back.

```rust src/remapper.rs
#[test]
fn reset_brings_back_the_saved_config() {
    let path = temp_config("reset");
    let mut config = Config::load(&path).unwrap();
    let view: SharedView = Arc::new(Mutex::new(View::default()));
    let mut state = ControllerState::new();

    // Teach it something, then ask the window's Reset.
    config.assign_key(0, 0x137, Button::South);
    // ... check South is on 0x137 ...

    { let mut v = view.lock().unwrap(); v.reset_requested = true; v.learning = Some(Button::East); }
    reset_if_asked(&view, &mut config, &path, &mut [None], &mut state);

    assert_eq!(south_keys(&config), [0x130], "South is on its old key again");
    // ... and the view's learning flag is cleared and the message says so ...
}
```

Clicking **Reset** on the real pad afterwards:

![Reset: back to the file on disk](./images/gui-reset.png)

### Look: the whole thing, by hand

```bash
cp configs/xbox-style.json my-config.json     # change "source" to your pad
cargo run -- gui my-config.json
```

1. Click **B**. It gets an orange outline.
2. Press the **X** button on the pad. The window says *B (East) now follows BTN_NORTH (key 0x133)*, and from now on pressing X lights **B**.
3. Click **Save config**. Open `my-config.json` in an editor and find the change.
4. Teach it something else, then click **Reset**. It reverts to the saved file.

![After learning: pressing the pad's X lights B](./images/gui-b-lit.png)

That last picture is my real pad again after a Reset: I am holding the pad's B, and the virtual B in the window lights in red. It is the whole project in one frame: a real button, a rule from the file, and a virtual button that answers.

### Try it

```bash
cargo test
```

61 tests at the end of step 16. The window itself is checked by eye (and by the people who used it), and everything it *does* is checked by tests.

Commits: `14 Click A Button, Press The Key You Want`, `15 Save What You Learned`, `16 A Reset Button`.

## The chapter in brief

- Put the rules in `Config` (`assign_key`), and let the window ask for them. The tests need no window.
- Show **three names** for a key: the one on the pad, the position, the kernel's. Each helps a different reader.
- A rebinding in the middle of a press leaves a button stuck. **Let go of everything** after a change of rules.
- Saving: write a temporary file and rename it; keep the file looking hand written; test the **round trip**.
- Pass a function plain arguments instead of a global, and its test can run without a window or a pad.

**Next:** [Chapter 9](./09-looking-back.md). Document it, honestly list what was not tested, and see where it could go.
