# Separating section flags from optimization flags

With the tests enabled and `OPTIMIZATION_FLAGS = -g` set in the RTEMS build configuration, the build failed with this:

```
check.c:367: undefined reference to `Stack_checker_Reporter'
```

The stack checker is the part of RTEMS that detects tasks running past the end of their stack. The cause was not in its code but in the compiler flags.

The full configuration was:

```
[DEFAULT]
RTEMS_POSIX_API = True
BUILD_TESTS = True
OPTIMIZATION_FLAGS = -g
[sparc/erc32]
```

It happened on several boards, among them `sparc/erc32`, `aarch64/raspberrypi4b` and `aarch64/zynqmp_apu`, and a clean rebuild did not help. That already suggested a cause outside any single board.

## Finding the cause

lostux [reported the error](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497). I built six boards across SPARC, RISC-V and AArch64 and [all of them passed](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497#note_143253). lostux then [found the difference](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497#note_143257) in their own configuration, the `-g` line. Kinsey Moore [explained why it matters](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497#note_143267). The option doesn't add to the default flags, it replaces them, and the defaults were carrying two flags that have nothing to do with optimization.

## What the two flags do

By default a compiler puts all the functions of a file into one block called `.text`. With `-ffunction-sections` every function gets its own section, and `-fdata-sections` does the same for variables. The linker can then throw away each section that nobody uses, which is known as “garbage collection”.

`check.c` depends on this. One of its functions, `rtems_stack_checker_switch_extension()`, refers to `Stack_checker_Reporter`, and that symbol exists only when the application turns the stack checker on.

```
with the section flags
  .text.rtems_stack_checker_switch_extension
     nobody calls it, so the linker drops it along with its reference

without them
  .text   (all of check.c in one block)
     one function is needed, so everything stays
     and Stack_checker_Reporter has to exist
```

So RTEMS needs these flags to link correctly, while they sat in an option that users are free to overwrite.

The reason the function refers to it is simple. On every task switch it checks whether the stack pointer is still in range and whether a known pattern at the end of the stack is intact. If not, it calls the reporter:

```
if ( !sp_ok || !pattern_ok ) {
  Stack_checker_Reporter( running, pattern_ok );
}
```

The reporter is chosen by the application, so `check.c` can only declare it. The application's configuration defines it, and only when the stack checker is enabled.

## The change

We discussed improving the comments, and Joel Sherrill was [wary of adding one more variable](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497#note_143343). In the end the flags moved to an option of their own, `SECTION_FLAGS`, as [Kinsey had proposed](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5497#note_143326). They come out of all five optimization files (`-O0`, `-O1`, `-O2`, `-Og` and `-Os`):

```diff
   - -O2
   - -g
-  - -fdata-sections
-  - -ffunction-sections
```

and go into the compiler flags for the BSP, the CPU kit and the tests separately:

```diff
-CFLAGS = ... ${OPTIMIZATION_FLAGS} ${ABI_FLAGS}
+CFLAGS = ... ${SECTION_FLAGS} ${OPTIMIZATION_FLAGS} ${ABI_FLAGS}
```

Users can now write whatever they like in `OPTIMIZATION_FLAGS` and the section flags survive. Anyone who really wants to change them still can, through `SECTION_FLAGS`.

There were three options on the table:

| Option | Why it was or wasn't taken |
|---|---|
| Better comments on `OPTIMIZATION_FLAGS` | Helps those who read them, and the build still breaks for the others |
| A code change in the stack checker | The code is correct, and other files could have the same problem |
| A separate build option | Users can't remove the flags by accident |

The new option is described in `optsectionflags.yml`. `BSP_OPTIMIZATION_FLAGS`, `CPUKIT_OPTIMIZATION_FLAGS` and `TEST_OPTIMIZATION_FLAGS` can each be set separately in RTEMS, so each of them now starts with `${SECTION_FLAGS}` and depends on the new file:

```diff
 default:
 - enabled-by: true
-  value: ${OPTIMIZATION_FLAGS}
+  value: ${SECTION_FLAGS} ${OPTIMIZATION_FLAGS}
-links: []
+links:
+- role: build-dependency
+  uid: optsectionflags
```

In the review, Kinsey noticed that nothing enforces a copyright line in these files, and Gedare Bloom [asked for one](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1089#note_144113), as a license without a copyright holder is unclear. He also asked for the option to be [documented](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1089#note_144569), so its description now explains what the flags are for and how to override them.

## Testing

I built `sparc/erc32` with the tests enabled and `OPTIMIZATION_FLAGS = -g`, the same configuration that failed before. It now links. I also [looked inside the object file](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1089#note_143808) with `objdump` to confirm that the functions of `check.c` really sit in their own sections.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
