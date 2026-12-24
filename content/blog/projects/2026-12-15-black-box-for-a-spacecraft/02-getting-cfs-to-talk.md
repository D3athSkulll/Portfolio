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

Each chapter answers one question, and the answer is what the next chapter needs.

| Chapter | The question it answers |
|---|---|
| [B1. Getting the Code](./02.1-getting-the-code.md) | What exactly is "cFS", when it's 25 repositories? |
| [B2. Building It](./02.2-building-it.md) | How does source become a spacecraft's worth of programs, and who decides what goes in? |
| [B3. It's Alive](./02.3-booting-cfs.md) | What is it saying when it starts, and how do you tell trouble from noise? |
| [B3.1. Who Calls Whom](./02.3.1-following-the-boot.md) | Which line of C printed that, and how do you find it in a large codebase? |
| [B4. Saying Hello From the Ground](./02.4-commands-and-telemetry.md) | How do you give it an order, and how does it answer? What do the bytes mean? |
| [B4.1. Freeze Frame](./02.4.1-follow-one-command.md) | What happens to a command between leaving your terminal and being obeyed? |
| [B5. Meet the Neighbours](./02.5-meet-the-neighbours.md) | What does a real app look like inside? (Yours will look the same.) |
| [B6. Poking a Running System](./02.6-poking-a-running-system.md) | What can operators change while it flies, without a restart? |
| [B7. Trust, but Test](./02.7-unit-tests-and-coverage.md) | How do you know what works, and what was never even run? |

![cmdUtil sends commands to CI_LAB on port 1234 and TO_LAB sends telemetry to tlm_recv on port 2234](./images/lab-link.svg)

*Where the part ends up: the spacecraft in one terminal, the ground's voice and ears in two others. You'll build this up from B3 to B4.*

## Tasks and Big Tasks

Along the way you'll find blocks headed **Task**. Each one can be solved with what you've read up to that point, plus some digging with `ls`, `grep`, `git` and the debugger. Some ask you to edit cFS, rebuild and watch what changes, then put it back. Try before you open the solution. That is where the understanding happens.

A **Big Task** has several steps and one purpose: you're given the goal and have to work out the route. Give each one a proper sitting.

- **Follow the heartbeat** ([B4.1](./02.4.1-follow-one-command.md)): map a loop through four apps, then speed it up.
- **The file clerk** ([B5](./02.5-meet-the-neighbours.md)): learn an app you've never read, from its source.
- **Three kinds of silence** ([B6](./02.6-poking-a-running-system.md)): tell three faults apart using telemetry alone.
- **The operations drill** ([B7](./02.7-unit-tests-and-coverage.md)): put the whole of Part B to work.

Don't only read the outputs. Run each command and compare. Your timestamps will differ and so will some addresses. When something else differs, that is worth five minutes of your curiosity.

**Next:** [Chapter B1](./02.1-getting-the-code.md) fetches the code.
