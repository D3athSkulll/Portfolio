# Separating the unit tests from the validation tests

RTEMS has several groups of tests, and each can be switched on or off in the build configuration. Chris Johns [found](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5568) that setting `BUILD_VALIDATIONTESTS = False` while keeping the other tests broke the build. `ts-unit-no-clock-0.exe`, a unit test, failed to link.

The unit tests were calling helpers such as `SetFatalHandler()` and `CallWithinISR()`. Those lived in a library called `libvalidation`, which belongs to the validation tests. Turn that group off and the library goes with it, and nothing in the build files said that the unit tests needed it.

The configuration that showed it:

```
[DEFAULT]
RTEMS_POSIX_API = True
RTEMS_DEBUG = True
BUILD_TESTS = True
BUILD_TMTESTS = False
BUILD_VALIDATIONTESTS = False
```

Some background on the names. “Unit tests” check single functions. “Validation tests” check that RTEMS meets its written requirements, which matters for users who need to qualify it, for example for space missions. Chris also noted in the issue that the documentation of these options doesn't mention any dependency between them.

## Finding the right home

I first added the missing dependency, and Chris [preferred to separate the two groups properly](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_150497). Three places were tried for the shared helpers.

**A new library, `libtestsupport`.** It worked, but RTEMS already had a library for this purpose, `librtemstest`. Sebastian Huber [suggested using that](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_150985).

**Inside `librtemstest` in `cpukit`.** Most helpers moved easily, except `tx-call-within-isr.c`. It has to trigger an interrupt from software, and every board does that in its own way, through a header called `tm27.h`. `cpukit` is the part of RTEMS that knows nothing about boards, so the header [was not visible there](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_151400). Adding the board headers to its include path made it build, and Gedare Bloom [rejected that](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_151721) as it breaks the separation between the two layers.

The reason for `tm27.h` is worth explaining. Some tests need code to run inside an interrupt, and `CallWithinISR()` provides that. It puts a request in a list, triggers an interrupt, and the interrupt handler takes the request and runs it:

```
void CallWithinISRRaise( void )
{
  Cause_tm27_intr();     /* defined by each board */
}
```

Sebastian [explained](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_151514) that triggering an interrupt from software is surprisingly hard to do across many boards. Not every interrupt controller supports it, and some that do have limits that make it useless for tests. So each board brings its own method in `tm27.h`, which was first written for one timing test. Another idea was to define an interface in `cpukit` and let each board implement it, but then test code would end up in the library that every application links.

**All of `librtemstest` in `testsuites/support`.** If the library needs the board, then `cpukit` is the wrong place for the library. [Sebastian's proposal](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_151751) was to move the whole thing out, headers included. This is what got merged.

```
before                               after
cpukit/libtest/        librtemstest  testsuites/support/src/
cpukit/include/rtems/  test headers  testsuites/support/include/rtems/
testsuites/validation/ helpers       testsuites/support/src/
libvalidation                        removed
```

## What the review caught

Sebastian built each version on `sparc/leon3` and `sparc/gr740` and [went through it in detail](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_161074). The points he found were:

- **The library was built twice.** One test listed it as a dependency even though its group already did. Everything still worked, and only the build log showed `librtemstest.a` being linked two times.
- **The Ada tests lost a header.** They include `rtems/test-info.h` and had no include path of their own, so they were depending on where it used to be.
- **The headers promised too much.** The new public headers declared functions that exist nowhere in the tree. A test author calling one would get a link error.
- **The same stack size macros were in two files.** Identical copies compile fine, until somebody changes only one.
- **Small edits hid in the move.** A trailing comma and a reordered block are harmless, but they make it harder to confirm that nothing else changed.

Two more came up in the second round. Two tests for the SPARC `gr712rc`, `gr740` and `gr765` boards still named the removed library, which the build tool ignores without a warning. And the commit message described steps between two versions of the merge request instead of the change itself.

Earlier, he had also pointed out why the [stack size macros matter](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_151642). Measuring test coverage needs a build without optimization, and that code uses far more stack, so the tests need larger stacks there.

This is his [final check](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1253#note_161169):

| Board | Configuration | Result |
|---|---|---|
| `sparc/leon3` | The one from the issue, validation tests off | No warnings, `ts-unit-no-clock-0` and `tftpfs` pass |
| `sparc/gr740` | SMP, debug and validation tests on | No warnings, `ts-validation-0`, `ts-validation-smp-only-0` and `ts-validation-no-clock-0` pass on four processors |

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- [Sebastian's version for the pre-qualified RTEMS](https://github.com/embedded-brains/rtems/commit/581b999583e7f77e6c02975a81c5938589cdb3ea)
