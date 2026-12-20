---
title: "B. Getting cFS to Talk: Build, Boot and Command"
---

In Part A you read about a flight system. Now you get one, running on your own computer, and you talk to it.

By the end of this part you will have built cFS from source, watched it boot, sent it commands, read its replies byte by byte, stopped and restarted an app while everything else kept running, and run its tests. Nothing you do here changes the source code for good. That starts in Part C.

## What you need

A computer running **Linux**. The commands in this part were run with gcc 16.2.1, CMake 4.5.1 and GNU make 4.4.1. On Windows, [WSL2](https://learn.microsoft.com/en-us/windows/wsl/install) gives you a Linux system to follow along in, though this series hasn't been tested there.

You also need a few ordinary tools: git, a C compiler, make, CMake and [jq](https://jqlang.org/) (only for the tests in B7).

```bash
# Ubuntu or Debian
sudo apt install git build-essential cmake jq

# Fedora
sudo dnf install git gcc make cmake jq

# Arch
sudo pacman -S git base-devel cmake jq
```

Everything else, including the programs that send commands and receive telemetry, comes with cFS itself.

Two chapters ask for one more tool each, and say how to install it when you get there: the debugger **gdb** in B4.1 and, if you want web pages of coverage, **lcov** in B7.

## Three terminals

From chapter B4 on you'll keep three terminal windows open. It helps to think of them as three places. **Terminal 1** plays the spacecraft and runs cFS. **Terminal 2** is the ground station's ears, running the telemetry receiver. **Terminal 3** is its voice, where you send commands.

In real life these are hundreds of kilometres apart. On your desk they are a few centimetres apart and talk over your computer's own network.

## The road through this part

| Chapter | What you do | What you learn |
|---|---|---|
| [B1. Getting the Code](./02.1-getting-the-code.md) | Clone the repository | Why one project is many repositories |
| [B2. Building It](./02.2-building-it.md) | Compile everything | Who decides what goes on the spacecraft |
| [B3. It's Alive](./02.3-booting-cfs.md) | Boot it | How to read what it tells you |
| [B3.1. Who Calls Whom](./02.3.1-following-the-boot.md) | Follow the boot in the source | How to find your way in a large codebase |
| [B4. Saying Hello From the Ground](./02.4-commands-and-telemetry.md) | Send commands, receive telemetry | What the bytes mean |
| [B4.1. Freeze Frame](./02.4.1-follow-one-command.md) | Pause a command with gdb | How it crosses from app to app |
| [B5. Meet the Neighbours](./02.5-meet-the-neighbours.md) | Read an app | The shape your own app will have |
| [B6. Poking a Running System](./02.6-poking-a-running-system.md) | Mute, reload, stop, restart | What operators can do in flight |
| [B7. Trust, but Test](./02.7-unit-tests-and-coverage.md) | Run the tests | How to know what was never run |

## Tasks and Big Tasks

Along the way you'll find blocks headed **Task**. Each one can be solved with what you've read up to that point, plus some digging with `ls`, `grep`, `git` and the debugger. Some ask you to edit cFS, rebuild and watch what changes, then put it back. Try before you open the solution. That is where the understanding happens.

A **Big Task** has several steps and one purpose: you're given the goal and have to work out the route. Give each one a proper sitting.

- **Follow the heartbeat** ([B4.1](./02.4.1-follow-one-command.md)): map a loop through four apps, then speed it up.
- **The file clerk** ([B5](./02.5-meet-the-neighbours.md)): learn an app you've never read, from its source.
- **Three kinds of silence** ([B6](./02.6-poking-a-running-system.md)): tell three faults apart using telemetry alone.
- **The operations drill** ([B7](./02.7-unit-tests-and-coverage.md)): put the whole of Part B to work.

Don't only read the outputs. Run each command and compare. Your timestamps will differ and so will some addresses. When something else differs, that is worth five minutes of your curiosity.

**Next:** [Chapter B1](./02.1-getting-the-code.md) fetches the code.
