# A Rust miscompilation traced into LLVM

A “miscompilation” is when the compiler turns correct code into a program that does something else, without a crash or a warning. This one is tracked in two places: [rust#164667](https://github.com/rust-lang/rust/issues/164667), where qarmin reported it, and [llvm#234781](https://github.com/llvm/llvm-project/issues/234781), which I opened after tracing it into LLVM. qarmin found it with a fuzzer, a tool that generates random programs and compares their output with and without optimization.

## The program

```rust
use std::hint::black_box as a;

fn main() {
    let b: i8 = a(0);
    let a = a(1);
    let a = (-2i128).rotate_right(1).checked_mul(a).unwrap_or(0);
    print!("{}", a);
    let a = (b as u128).abs_diff(b as u16 as u128);
    print!("{}", a)
}
```

`black_box` hides a value from the optimizer, so the compiler can't calculate everything in advance. The program prints two numbers directly after each other:

1. In binary, `-2` is all ones with a zero at the end. Rotating it right by one moves that zero to the front, which gives the largest `i128`, 170141183460469231731687303715884105727. Multiplied by 1 it stays the same.
2. `b` is converted to `u128` in two ways, directly and through `u16`, and the two are subtracted. As `b` is 0, both are 0 and the difference is 0.

```
rustc check-interaction.rs                  ...1057270   correct
rustc -C opt-level=1 check-interaction.rs   ...1057271   wrong
```

Only the last digit changes. The first number is right in both cases, and the second one becomes 1.

## What the Rust issue established

qarmin tested several releases. Rust 1.98.0 is fine and 1.99.0 is not, and among the nightly builds the change falls between two consecutive days:

| Version | Wrong output |
|---|---|
| stable 1.98.0 | no |
| nightly-2026-08-05 | no |
| nightly-2026-08-06 | yes |
| stable 1.99.0 and 1.99.1 | yes |
| beta 1.100.0, nightly 1.101.0 | yes |

saethlin [bisected it](https://github.com/rust-lang/rust/issues/164667#issuecomment-6318867301) to [the pull request that updated Rust to LLVM 23](https://github.com/rust-lang/rust/pull/158734), and advised checking whether a miscompilation comes from LLVM or from Rust's own optimizer. Rust compiles in stages. It first produces its own intermediate form called MIR, optimizes that, and hands the result to LLVM, which optimizes again and generates the machine code. With `-Zmir-opt-level=0` the MIR optimizations are off, and the wrong output stayed. That argues against MIR as the cause.

I then [reported what I had found in the LLVM stage](https://github.com/rust-lang/rust/issues/164667#issuecomment-6319577707). As the fault was on the LLVM side, apiraino and maxdexh suggested reporting it there. The Rust issue is now labelled as a regression between stable releases and as waiting on LLVM.

## Finding the first wrong step

LLVM works in “passes”, small steps that each transform the program a little. It can be told to stop after a certain number of them, so by checking the output at different points you can search for the first pass that turns a correct program into a wrong one.

In this build that was number 1036, “Merge disjoint stack slots”, also known as **stack coloring**. The number is only its position in the log for this program. The pass looks at the period in which each stack variable is in use, its “lifetime”. If two lifetimes don't overlap, both variables can share the same memory, which makes the stack smaller. With the pass disabled, the output is correct.

## What the assembly shows

osa1 asked for the generated IR, so that others could reproduce the bug without Rust. From that IR I [generated the assembly](https://github.com/llvm/llvm-project/issues/234781#issuecomment-6485345258), and these are the lines that matter:

```
movb    $0, (%rsp)       store b, which is 0
movsbq  (%rsp), %r10     read b, first time
movq    $0, 8(%rsp)
movq    $1, (%rsp)       store the 128-bit 1 in the same place
...
movsbl  (%rsp), %edx     read b, second time, and get 1
```

`b` and the 128-bit number share the slot at `(%rsp)`. That would be fine if `b` was not needed anymore, but there is a second read of it after the overwrite. x86 stores the lowest byte first, so this read gets the low byte of the 128-bit 1, which is 1. One conversion of `b` now uses 0 and the other uses 1, and their difference is the wrong digit.

## Where the second read comes from

In LLVM IR, `b` is loaded only once. Both conversions use that single value:

```
%0   = load i8, ptr %_0.i
%_11 = sext i8 %0 to i128
%_13 = sext i8 %0 to i16
```

(`sext` means “sign extend”, making a number wider while keeping its value.) After “instruction selection”, where LLVM picks real x86 instructions, [there are two loads](https://github.com/llvm/llvm-project/issues/234781#issuecomment-6666312095):

```
%3:gr64 = MOVSX64rm8 %stack.1._0.i     first read
LIFETIME_END %stack.1._0.i             b is no longer needed
...
%23:gr32 = MOVSX32rm8 %stack.1._0.i    second read, too late
```

`LIFETIME_END` is a promise to the later passes that the slot is free from there on. Stack coloring relies on it and gives the slot to the 128-bit number, while the second read breaks the promise. So stack coloring makes the mistake visible, and the mistake itself is made earlier, during instruction selection.

## The reduced test case

ChoKyuWon first noticed that the output is right when either [Rust's inlining is on or LLVM's is off](https://github.com/llvm/llvm-project/issues/234781#issuecomment-6489020051), and then wrote [a small LLVM IR program](https://github.com/llvm/llvm-project/issues/234781#issuecomment-6491180738) that shows the bug without Rust. The core of it:

```
store i8 0, ptr %p8
%b = load i8, ptr %p8
call void @llvm.lifetime.end.p0(ptr %p8)      ; p8 ends here
call void @llvm.lifetime.start.p0(ptr %p128)
store i128 1, ptr %p128
...
%s = sext i8 %b to i128
%t = sext i8 %b to i16
```

Run through `llubi`, which interprets the IR directly, it gives `0 0`. Compiled and run through `lli` it gives `0 1`. So the IR is valid and the code generator gets it wrong. The LLVM issue was then labelled for SelectionDAG, the part of LLVM that does instruction selection as a graph.

## Experiments

I changed one thing at a time to see [what the bug depends on](https://github.com/llvm/llvm-project/issues/234781#issuecomment-7932508795):

| Experiment | Result | What it suggests |
|---|---|---|
| Disable stack coloring | Correct output, both loads still there | The extra load exists before this pass |
| Disable the DAG combiner | One load before the end marker, correct output | The extra load comes from the combiner |
| Keep only one of the two `sext` | Correct output | The second load is needed for the bug |
| Remove `rotate_right`, or use `wrapping_mul` | Correct output | These shape the value that overwrites the slot |
| Disable the machine scheduler | Order of the loads doesn't change | The order is already fixed before it |

## The working theory

The “DAG combiner” simplifies the graph before instructions are picked. x86 can load a byte and widen it in one instruction (`MOVSX`), so the combiner merges a load with the `sext` after it. The function for this is `tryToFoldExtOfLoad()` in `DAGCombiner.cpp`:

```
SDValue ExtLoad = DAG.getExtLoad(ExtLoadType, SDLoc(LN0), VT,
                                 LN0->getChain(), LN0->getBasePtr(),
                                 N0.getValueType(), LN0->getMemOperand());
```

In this graph, the order of memory operations is given by “chains”. An operation comes after whatever its chain points to, and operations that are not connected can end up in any order. The new load takes the chain that went *into* the original load. With two `sext` users the load is folded twice, and my theory is that the second load has nothing that places it before `LIFETIME_END`. It may then be put after the point where the slot is reused.

This part is **not confirmed yet**. It fits the experiments, but I haven't seen the graph at the second fold. The next step is to dump it and look at the chain of the second load. If it is the original input, a possible fix is to connect it to the updated chain. I have asked on the issue whether this is the right place to look.

## Reproducing it

```
rustc -C opt-level=1 check-interaction.rs -o out && ./out

llc -O1 check-interaction.ll -o check-interaction.s
llc -O1 -print-after-all check-interaction.ll -o debug.s 2> passes.log
```

The first line shows the wrong output. The other two start from the LLVM IR and give the assembly and a dump of the code after every pass. This was on `x86_64-unknown-linux-gnu` with LLVM 23.1.4. The LLVM issue is open and assigned to me.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- [The fuzzer that found it](https://github.com/qarmin/rs-compiler-fuzzer)
- [Generated code and compiler dumps](https://drive.google.com/drive/folders/1X8XNCirOO83RqJtvH_bOQwfYmRPEFgtn?usp=sharing)
