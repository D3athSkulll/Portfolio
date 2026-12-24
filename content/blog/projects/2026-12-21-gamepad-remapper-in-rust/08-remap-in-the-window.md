---
title: "8. Remap in the Window: Click, Press, Save, Reset"
---

Editing JSON to move a button is what programmers do. Everyone else would like to click the button they want to change, press the key they want it to be, and have it work. This chapter adds that to the window: **click, press, save, reset**. It finishes the tool.

You will notice that little of the chapter is about drawing. Almost every step is a small, testable change to the *config*, and the window only asks for it. That is the payoff for the structure we have kept since chapter 2.

## Click a button, press the key you want

![Click a button, press a key, the rule changes; Save writes the file and Reset reads it again](./images/remap-flow.svg)

*The four moves of this chapter, in the order a user makes them.*

Here is the idea in one paragraph. Click a button in the picture: it gets an orange outline, and the window says *Press the key you want for B (East), or Esc to cancel*. The next key that goes down, on **any** device in the config, becomes that button. The message then says what happened, with the common name next to the code:

![Waiting for a key: the window says what it is waiting for](./images/gui-learning.png)

*The orange outline and the message mean: the next key press is for B.*

I clicked **B** and pressed the pad's **X** button. The window answered:

![The new rule, named in plain words](./images/gui-learned.png)

*"B (East) now follows BTN_NORTH (key 0x133)."*

Three names for one thing, and each is for a different reader. **B** is what is printed on the pad, **East** is the position (chapter 2), and **BTN_NORTH, 0x133** is what the kernel calls it and what the config file will say (chapter 7 explained why the pad's X is "north"). To print the third one we need the lookup from chapter 2 **backwards**, from a code to a name. `build.rs` already has the table, so it now also writes `key_name`, `abs_axis_name` and `rel_axis_name`. In the header many names share a number (`BTN_SOUTH`, `BTN_A` and `BTN_GAMEPAD` are all 0x130), so going backwards has to pick one: the rule is "the **last** numeric definition wins", which gives `BTN_SOUTH` and not `BTN_GAMEPAD`, the name we want to see in a file.

### The config does the thinking

Do not put the rules in the window. Put them in `Config`, as one method, and test it with no window at all. Two rules:

1. A **button has one home**: assigning B to a key removes whatever key pressed B before.
2. A **key means one thing**: if the key was pressing something else, it no longer does.

Both are in the tests, and both tests are worth reading closely: three different mistakes in this method all pass a casual look.

### The stuck button

Testing this live found a bug that no unit test I had written could have. I clicked **B**, pressed a key to teach it, and then **B stayed lit**. Forever, even with nothing held.

The reason is the order of things. The key press that *triggered* the teaching had already been counted, under the **old** rules, when the learning began. Then the key was let go, and under the **new** rules the release went to **B**. So the old button never got its release, and B got a release without a press: one button was left down.

The fix is blunt and right: after any rebinding, **let go of every button** (`ControllerState::release_all_buttons`). A button held across a change of rules has no sensible meaning, and a game that sees every button release for a moment carries on without noticing.

### Assignment 14: Click A Button, Press The Key You Want

Here is the assignment:

- Extend `build.rs` and `src/codes.rs` with `key_name(code)`, `abs_axis_name(code)` and `rel_axis_name(code)`, which return the kernel's name, preferring the last numeric define. Put this in **this** commit: the window needs it, and every commit in the repository must build.
- Add `Config::assign_key(slot, code, button)` with the two rules above.
- Make `InputDevice` remember the last key that went down (`last_key`), and add `reload(&InputConfig)`, which rebuilds its lookup tables.
- Add `ControllerState::release_all_buttons()`.
- In the shared `View`, add `learning: Option<Button>` and `message: String`. Clicking a button in the window sets `learning`, and Esc clears it.
- In `remapper::run`, after polling a device, if `learning` is set and the device saw a key, call `assign_key`, reload that device, release all buttons, clear `learning`, and set the message to `<label> (<Position>) now follows <KERNEL_NAME> (key 0x<code>)`.
- Write the tests below first.
- Hint: a button is removed from **every** device (it has one home in the whole config), but a key code is removed only from the device it came from. Key 0x130 on a keyboard is not key 0x130 on a pad.

The reverse lookup, and a test that every name we can print parses back to its own code:

```rust src/codes.rs
    /// From a number back to a name: we expect the modern name (BTN_SOUTH, not
    /// BTN_A), and None for a number the header does not define.
    #[test]
    fn going_back_picks_the_most_specific_name() {
        assert_eq!(key_name(0x130), Some("BTN_SOUTH"));
        assert_eq!(key_name(0x133), Some("BTN_NORTH"));
        assert_eq!(key_name(2), Some("KEY_1"));
        assert_eq!(abs_axis_name(0x10), Some("ABS_HAT0X"));
        assert_eq!(rel_axis_name(1), Some("REL_Y"));
        assert_eq!(key_name(0xfff0), None);
    }

    /// Round trip over every code: whatever name we give a number must read back as
    /// the same number, or a saved config would change meaning.
    #[test]
    fn every_code_we_can_name_parses_back_to_itself() {
        for code in 0..=0x2ff {
            if let Some(name) = key_name(code) {
                assert_eq!(parse_key(name), Some(code), "{name}");
            }
        }
        for code in 0..=0x3f {
            if let Some(name) = abs_axis_name(code) {
                assert_eq!(parse_abs_axis(name), Some(code), "{name}");
            }
            if let Some(name) = rel_axis_name(code) {
                assert_eq!(parse_rel_axis(name), Some(code), "{name}");
            }
        }
    }
```

The two rules, as tests. After `assign_key(0, 0x137, Button::South)` South has exactly one key (the new one), the right bumper has none, and the old South key is unbound. That last part is a choice, and the test says so; a friendlier design would swap the two (see the Big Task).

```rust src/config.rs
    /// Assigning the right bumper's key to South: South has only that key, the old
    /// South key is unbound, and the right bumper button lost its key.
    #[test]
    fn assigning_a_key_moves_the_button_to_it() {
        let mut config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
        config.assign_key(0, 0x137, Button::South);

        let keys = &config.inputs[0].keys;
        let south: Vec<u16> = keys.iter().filter(|k| k.button == Button::South).map(|k| k.code).collect();
        assert_eq!(south, [0x137], "South has exactly one key now, the new one");
        assert!(keys.iter().all(|k| k.button != Button::RightBumper || k.code != 0x137));
        assert_eq!(keys.iter().filter(|k| k.code == 0x137).count(), 1, "a key means one thing");
        assert!(!keys.iter().any(|k| k.code == 0x130));
        assert!(!keys.iter().any(|k| k.button == Button::RightBumper));
    }

    /// Repeating an assignment must not add a second copy of the key.
    #[test]
    fn assigning_the_same_key_again_changes_nothing() {
        let mut config = Config::parse(include_str!("../configs/xbox-style.json")).unwrap();
        let before = config.inputs[0].keys.len();
        config.assign_key(0, 0x130, Button::South);
        assert_eq!(config.inputs[0].keys.len(), before);
    }
```

### Check your work

```bash
cargo test
cp configs/xbox-style.json my-config.json      # change "source" to your pad
cargo run -- gui my-config.json
```

54 tests pass. In the window: click **B**, then press the **X** button on the pad. The window says *B (East) now follows BTN_NORTH (key 0x133)*, and from now on pressing X lights **B**. Commit it as `14 Click A Button, Press The Key You Want`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/35d14147d04e8c458c42dfc0a7436d182631ac13">Code review: 14 Click A Button, Press The Key You Want</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/35d14147d04e8c458c42dfc0a7436d182631ac13.patch">Patch for step 14</a>
</div>

### Code review

`assign_key` is the two rules in six lines. Note the asymmetry from the Hint:

```rust src/config.rs
    /// Make key `code` on device `slot` press `button`. A button has only one key in
    /// the whole config, and a key means only one button on its device, so both old
    /// bindings go first.
    pub fn assign_key(&mut self, slot: usize, code: u16, button: Button) {
        for input in &mut self.inputs {
            // Take the button away from every device...
            input.keys.retain(|k| k.button != button);
        }
        // ...and take the key away from whatever button it pressed before.
        self.inputs[slot].keys.retain(|k| k.code != code);
        self.inputs[slot].keys.push(KeyEntry { code, button });
    }
```

`learn_key` is the glue: it looks at what each device last saw, and rebuilds the tables on the spot. The call to `release_all_buttons` is the stuck button fix:

```rust src/remapper.rs
/// Bind the key just pressed to the button the window is waiting for, and rebuild
/// that device's rules on the spot.
fn learn_key(
    view: &SharedView,
    config: &mut Config,
    slot: usize,
    code: u16,
    device: &mut InputDevice,
    state: &mut ControllerState,
) {
    let mut view = view.lock().unwrap();
    // Not learning: the key press was just a key press.
    let Some(button) = view.learning.take() else { return };

    // The press that started this was already counted under the old rules, and its
    // release will be counted under the new ones. Without releasing everything, the old
    // button would never be let go.
    config.assign_key(slot, code, button);
    // The rules changed while keys may be held: let go of everything so no button
    // sticks.
    state.release_all_buttons();
    // Name the key the way the kernel does, with its code, for example BTN_SOUTH
    // (key 0x130).
    let key = format!("{} (key {code:#05x})", crate::codes::key_name(code).unwrap_or("an unnamed key"));
    let what = format!("{} ({button:?}) now follows {key}", button.label());
    match device.reload(&config.inputs[slot]) {
        Ok(()) => view.message = what.clone(),
        Err(e) => view.message = format!("could not rebuild the mapping: {e}"),
    }
    log::info!("{what} on {}", config.inputs[slot].source);
}
```

### Task: write down what you learned

Add a test for `release_all_buttons`, and then write, in one sentence for the commit message, *why* the stuck button happened. If you cannot, the fix will look arbitrary to the next reader.

<details>
<summary>Solution</summary>

The test presses two buttons with `set_button`, calls `release_all_buttons()`, and asserts that `is_pressed` is false for both. And the sentence: *"The press that started the learning was counted under the old mapping, so its release went to the new button and the old one stayed down; after a rebind all buttons are let go."*

</details>

### Big Task: swap instead of drop

Change `assign_key` so that when you give `B` a key that was pressing `Y`, `Y` receives `B`'s old key instead of being left with none. Write the test first, then decide whether it is **better**. Is it ever surprising to the user?

## Save what you learned

The new mapping dies when the window closes. A **Save config** button writes it back to the file you started with. The config types have only been *read* so far (`Deserialize`), and now they must be *written*. Writing is not just reading backwards: the file must go back to **kernel names** and not numbers, and the serial back to hex. That is why chapter 2's types read with `try_from`: its sibling, `into`, does the reverse.

Because writing code is quick to write and easy to get *almost* right, the test that matters is a **round trip**: save, read it back, and require that nothing changed.

Two details make the saved file nicer to own:

- **Write to a temporary name, then rename.** If the program crashes halfway through writing, a rename never leaves a half-written config: the old one is still there.
- **Keep the pairs on one line.** `serde_json::to_string_pretty` puts `["BTN_SOUTH", "south"]` on four lines, which is unreadable. A small `one_line_pairs` pass over the output puts them back, so the saved file still looks like the one you wrote by hand.

### The other half of try_from

Chapter 2 read a pair of names and turned it into a number with `#[serde(try_from = "...")]`. Writing needs the opposite: hold a number, write a name. serde's matching attribute is `into`, and it needs a `From` going the other way. This is chapter 2's `Key` with both directions (add `serde` with `derive`, and `serde_json`):

```rust src/main.rs
use serde::{Deserialize, Serialize};

/// Read as ["BTN_SOUTH", "south"], held as a number, written back as a name.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(try_from = "(String, String)", into = "(String, String)")]
struct Key {
    code: u16,
    button: String,
}

const NAMES: [(&str, u16); 2] = [("BTN_SOUTH", 0x130), ("BTN_EAST", 0x131)];

impl TryFrom<(String, String)> for Key {
    type Error = String;
    fn try_from((name, button): (String, String)) -> Result<Key, String> {
        let (_, code) = NAMES.iter().find(|(n, _)| *n == name).ok_or(format!("unknown key name {name:?}"))?;
        Ok(Key { code: *code, button })
    }
}

/// The other direction. `into` needs `From<Key>` for the pair (which gives `Into` for free).
impl From<Key> for (String, String) {
    fn from(key: Key) -> (String, String) {
        let (name, _) = NAMES.iter().find(|(_, c)| *c == key.code).expect("every code we hold has a name");
        (name.to_string(), key.button)
    }
}

fn main() {
    let read: Vec<Key> = serde_json::from_str(r#"[["BTN_EAST", "south"]]"#).unwrap();
    println!("held:    {read:?}");
    let written = serde_json::to_string(&read).unwrap();
    println!("written: {written}");
    let again: Vec<Key> = serde_json::from_str(&written).unwrap();
    println!("same after a round trip: {}", again == read);
    println!("pretty:\n{}", serde_json::to_string_pretty(&read).unwrap());
}
```

```text
held:    [Key { code: 305, button: "south" }]
written: [["BTN_EAST","south"]]
same after a round trip: true
pretty:
[
  [
    "BTN_EAST",
    "south"
  ]
]
```

Two things to notice. `into` needs `Clone`, because serde converts a *copy* and leaves your value alone. And look at the pretty output: one short rule has become six lines. That is why `one_line_pairs` exists.

Why a temporary file and a rename? Writing a file is many small writes, and a crash or a full disk can stop it halfway, leaving a config that no longer parses: the one file you need in order to start again. `rename` is different. When both names are on the same filesystem, the kernel swaps the name over in one step, so anyone who opens the path gets either the whole old file or the whole new one. That is also why the temporary file goes *next to* the real one, not in `/tmp`. `/tmp` is often a different filesystem, and there `rename` fails rather than copying.

### Assignment 15: Save What You Learned

Here is the assignment:

- Derive `Serialize` for the config types, and give `KeyEntry`, `AxisEntry` and `Serial` an `into = "..."` next to their `try_from`, so that keys and axes are written with the kernel's names (using the reverse lookups from step 14).
- Add `Config::save(path)`: pretty JSON, pairs back on one line by `one_line_pairs`, written to `<path>.json.tmp` and then renamed over the real file.
- Add a **Save config** button to the window, and make the engine write the file when it is asked. The message afterwards is `saved to <path>`.
- Write the two tests below first.
- Hint: compare `serde_json::to_string(&config)` of the original and of the re-read copy, and also `derive_features()`, so that a field lost on the way out is noticed.

```rust src/config.rs
    /// Round trip: write a config out, read it back, and nothing has changed.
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

    /// The tidied file has each pair on one line and still reads back the same.
    #[test]
    fn pairs_are_put_back_on_one_line() {
        let config = Config::parse(EXAMPLE).unwrap();
        let tidy = one_line_pairs(&serde_json::to_string_pretty(&config).unwrap());
        assert!(tidy.contains(r#"["BTN_SOUTH", "south"],"#), "{tidy}");
        assert!(tidy.contains(r#"["REL_X", "yaw_diff", 1023, -1023],"#), "{tidy}");
        let again = Config::parse(&tidy).unwrap();
        assert_eq!(again.derive_features(), config.derive_features());
        assert_eq!(again.inputs[2].axes[0].src, config.inputs[2].axes[0].src);
    }
```

### Check your work

```bash
cargo test
cargo run -- gui my-config.json      # click B, press X on the pad, click Save config
cat my-config.json
```

57 tests pass. The window says where it wrote the file:

![The window says where it saved](./images/gui-saved.png)

*After Save config: the message names the file.*

and the file looks like the one you wrote by hand. This is the end of the key list in mine, where `BTN_TR` has become the south button because of an earlier experiment:

![The saved config, still hand-written looking](./images/term-saved-config.png)

*One pair per line, kernel names and common names, as if typed by a person.*

Commit it as `15 Save What You Learned`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/d5ef316860f5f15a31627cb22ad7197177c43d23">Code review: 15 Save What You Learned</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/d5ef316860f5f15a31627cb22ad7197177c43d23.patch">Patch for step 15</a>
</div>

### Code review

`save` is the temporary name and the rename. Read the two `with_context` messages: each says which file failed and what we were doing to it.

```rust src/config.rs
    /// Write the config back to a file, with kernel names and tidy pairs.
    pub fn save(&self, path: impl AsRef<Path>) -> Result<()> {
        let path = path.as_ref();
        let text = one_line_pairs(&serde_json::to_string_pretty(self)?);
        // Write a temporary file and rename it over the real one. A rename is all or
        // nothing, so a crash half way cannot leave a broken config behind.
        let temporary = path.with_extension("json.tmp");
        fs::write(&temporary, text + "\n").with_context(|| format!("cannot write {}", temporary.display()))?;
        fs::rename(&temporary, path).with_context(|| format!("cannot replace {}", path.display()))?;
        Ok(())
    }
```

and the tidy pass is a plain function from text to text, so it has its own test:

```rust src/config.rs
/// serde_json's pretty printer puts every item of a list on its own line, so one key
/// pair takes four lines. This puts each innermost list back on one line, so a saved file
/// still reads like the one written by hand.
fn one_line_pairs(pretty: &str) -> String {
    let mut out = Vec::new();
    let mut lines = pretty.lines();
    while let Some(line) = lines.next() {
        // A line that is only "[" opens a list of plain values (a pair). Anything
        // else is copied as it is.
        if line.trim() != "[" {
            out.push(line.to_string());
            continue;
        }
        let indent = &line[..line.len() - line.trim_start().len()];
        let mut items = Vec::new();
        let mut closing = "]";
        // Collect the items up to the closing bracket, then write them on a single
        // line.
        for inner in lines.by_ref() {
            if inner.trim_start().starts_with(']') {
                closing = inner.trim();
                break;
            }
            items.push(inner.trim().trim_end_matches(',').to_string());
        }
        out.push(format!("{indent}[{}{closing}", items.join(", ")));
    }
    out.join("\n")
}
```

### Task: break the saved file

Save a config, then open the saved file and change one key name to `BTN_TYPO`. Start the program with it. What do you expect to see, and why is that a good sign about the round trip?

<details>
<summary>Solution</summary>

You get `unknown key name "BTN_TYPO"` with its line and column, the same error as chapter 2. The saved file is read by exactly the same code as the one you wrote by hand, so it gets the same checks and the same messages: there is no second, more forgiving reader to drift apart from the first.

</details>

## Reset

Experimenting is only comfortable if you can undo it. **Reset** forgets what you changed and reads the config file again, which brings back whatever was last saved, or the file you started with if you never saved. Then it reloads each open device's tables and lets go of all the buttons (the stuck button again).

One thing to guard. Devices are matched to the config **by position**: slot 0 is the first entry in `inputs`. If someone edited the file so that it now lists different devices, the slots no longer line up. So Reset **refuses** and says so, and `Config::same_devices` is the check.

The interesting part is the **test**, because it needs no window and no pad. `reset_if_asked` takes plain arguments (the shared view, the config, a path, the devices, the state), so a test can make them up: write a temporary config, teach it something, ask for a reset, and check that the old key is back.

### Assignment 16: A Reset Button

Here is the assignment:

- Add `Config::same_devices(&other) -> bool`, true when both list the same sources in the same order.
- Add `reset_requested` to the `View`, and a **Reset** button beside Save config.
- Add `reset_if_asked(view, config, path, devices, state)` to `remapper.rs`. It clears `learning`, loads the file, and if it lists the same devices, swaps the config, reloads every open device, releases all buttons and sets the message to `back to the config in <path>`. If the devices differ it sets `the file now lists other devices, restart to use it`, and if the file cannot be read it sets `could not reset: <error>`.
- Write the tests below first, with a helper that writes a temporary config.

```rust src/remapper.rs
    /// A copy of the Xbox-style config in the temp directory, so tests can save over
    /// it.
    fn temp_config(name: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("remapper-{name}-{}.json", std::process::id()));
        std::fs::write(&path, include_str!("../configs/xbox-style.json")).unwrap();
        path
    }

    /// Teach South a new key, ask for a reset: South is back on its old key, the
    /// request and the half-finished learn are cleared, and the message says so.
    #[test]
    fn reset_brings_back_the_saved_config() {
        let path = temp_config("reset");
        let mut config = Config::load(&path).unwrap();
        let view: SharedView = Arc::new(Mutex::new(View::default()));
        let mut state = ControllerState::new();

        config.assign_key(0, 0x137, Button::South);
        let south_keys = |c: &Config| c.inputs[0].keys.iter().filter(|k| k.button == Button::South).map(|k| k.code).collect::<Vec<_>>();
        assert_eq!(south_keys(&config), [0x137]);

        {
            let mut v = view.lock().unwrap();
            v.reset_requested = true;
            v.learning = Some(Button::East);
        }
        reset_if_asked(&view, &mut config, &path, &mut [None], &mut state);

        assert_eq!(south_keys(&config), [0x130], "South is on its old key again");
        let v = view.lock().unwrap();
        assert!(!v.reset_requested && v.learning.is_none());
        assert!(v.message.starts_with("back to the config"), "{}", v.message);
        std::fs::remove_file(&path).unwrap();
    }

    /// Without a request, the taught key stays.
    #[test]
    fn reset_does_nothing_unless_asked() {
        let path = temp_config("quiet");
        let mut config = Config::load(&path).unwrap();
        config.assign_key(0, 0x137, Button::South);
        let view: SharedView = Arc::new(Mutex::new(View::default()));
        reset_if_asked(&view, &mut config, &path, &mut [None], &mut ControllerState::new());
        assert!(config.inputs[0].keys.iter().any(|k| k.code == 0x137), "still as taught");
        std::fs::remove_file(&path).unwrap();
    }

    /// A save writes the taught key to the file, and reading the file back finds
    /// it.
    #[test]
    fn saving_writes_what_was_taught() {
        let path = temp_config("save");
        let mut config = Config::load(&path).unwrap();
        config.assign_key(0, 0x137, Button::South);
        let view: SharedView = Arc::new(Mutex::new(View { save_requested: true, ..View::default() }));
        save_if_asked(&view, &config, &path);

        let reread = Config::load(&path).unwrap();
        assert!(reread.inputs[0].keys.iter().any(|k| k.code == 0x137 && k.button == Button::South));
        assert!(view.lock().unwrap().message.starts_with("saved to"));
        std::fs::remove_file(&path).unwrap();
    }
```

### Check your work

```bash
cargo test
cargo run -- gui my-config.json      # teach a key, then click Reset
```

61 tests pass. Teach something, click **Reset**, and the old rule is back:

![Reset: back to the file on disk](./images/gui-reset.png)

*The message names the file the rules came from.*

![The four window states in a row: waiting for a key, the new rule, saved, and reset](./images/gp-window-flow.gif)

*The whole chapter as one loop, from my own screenshots of the real window.*

![After a reset: pressing the pad's B lights the virtual B](./images/gui-b-lit.png)

*After a Reset I held the pad's B, and the virtual B lights in red. That is the whole project in one frame: a real button, a rule from a file, and a virtual button that answers.*

Commit it as `16 A Reset Button`.

<div class="step-links">
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/f76c1e9f5c182220bec0570c6bccd06f78da5fca">Code review: 16 A Reset Button</a>
<a href="https://github.com/Popocatepetll/gamepad-remapper-rs/commit/f76c1e9f5c182220bec0570c6bccd06f78da5fca.patch">Patch for step 16</a>
</div>

### Code review

`reset_if_asked` is the whole feature. Read it for its order: take the request flag first (so a reset asked twice is one reset), then refuse if the devices differ, and only then swap the config and rebuild.

```rust src/remapper.rs
/// If the window asked for a reset, read the config file again and go back to it.
fn reset_if_asked(
    view: &SharedView,
    config: &mut Config,
    path: &PathBuf,
    devices: &mut [Option<InputDevice>],
    state: &mut ControllerState,
) {
    let mut view = view.lock().unwrap();
    // Read and clear the request in one step.
    if !std::mem::take(&mut view.reset_requested) {
        return;
    }
    // A reset also cancels a half-finished learn.
    view.learning = None;

    let fresh = match Config::load(path) {
        // Open devices are matched to the config by position, so a file that now
        // lists other devices cannot be applied to them. Then the user has to restart.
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
    *config = fresh;
    // Give every open device the old rules back.
    for (slot, device) in devices.iter_mut().enumerate() {
        if let Some(device) = device {
            if let Err(e) = device.reload(&config.inputs[slot]) {
                log::warn!("could not rebuild the mapping for {}: {e}", config.inputs[slot].source);
            }
        }
    }
    // The rules changed while keys may be held: let go of everything so no button
    // sticks.
    state.release_all_buttons();
    view.message = format!("back to the config in {}", path.display());
    log::info!("{}", view.message);
}
```

and the one method it leans on:

```rust src/config.rs
    /// True if both configs list the same device paths in the same order. Open
    /// devices are matched to the config by position, so only then may one config replace
    /// the other while the program runs.
    pub fn same_devices(&self, other: &Config) -> bool {
        self.inputs.len() == other.inputs.len()
            && self.inputs.iter().zip(&other.inputs).all(|(a, b)| a.source == b.source)
    }
```

## The chapter in brief

- Put the rules in `Config` (`assign_key`), and let the window ask for them. The tests need no window.
- Show **three names** for a key: the one on the pad, the position, the kernel's. Each helps a different reader.
- A rebinding in the middle of a press leaves a button stuck. **Let go of everything** after a change of rules.
- Saving: write a temporary file and rename it, keep the file looking hand written, and test the **round trip**.
- Pass a function plain arguments instead of a global, and its test can run without a window or a pad.

**Next:** [Chapter 9](./09-looking-back.md). Document it, say plainly what was not tested, and look at where it could go.
