# Clock tests for dates after 2100

A year that divides by 4 is a leap year, with two exceptions. A year that divides by 100 is not a leap year, unless it also divides by 400. So 2000 was a leap year and 2100 will not be, and a clock that only knows the first rule goes wrong after 28 February 2100.

RTEMS gained support for dates that far out in [!339](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/339#note_143598) by zack liang. Before it, `rtems_clock_get_tod()` calculated the date with its own arithmetic, and that was replaced by the standard `gmtime()`, which knows all the leap year rules. The years from 2100 to 4095 still needed tests, but checking each of them would slow down the test suite. [The issue](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5507) asked for coverage without the extra run time.

## Picking the years

A handful of dates is enough if each one checks a different rule. The test `spclock_err02` sets the clock to one second before midnight, waits, and checks the date it wakes up to.

| Set to | Expected next day | What it checks |
|---|---|---|
| 28 Feb 2100 | 1 March | Divides by 100, not a leap year |
| 28 Feb 2400 | 29 Feb | Divides by 400, a leap year |
| 28 Feb 2800 | 29 Feb | Same rule, further out |
| 28 Feb 4000 | 29 Feb | Same rule, near the end |
| 1 March 4095 | accepted | The last supported year |
| 1 Jan 4096 | rejected | `RTEMS_INVALID_CLOCK` |

Joel Sherrill's suggestion in the issue was to test a single day per year, or to put the tests somewhere else. I first wrote a separate test, and Gedare Bloom preferred [adding a few cases to `spclock_err02`](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1103#note_144158). He also [suggested the years 2800 and 4000](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1103#note_149083).

The test still has the older dates, the ends of 1991, 1999 and 2000, and all of them are now in chronological order. The year 4096 comes last, as it is the one that has to fail.

## The supported range

My first version had failing tests, and I explained them by saying that `rtems_clock_set()` refuses every year from 2100 on. Gedare Bloom [asked me to show where that happens](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1103#note_145075). The validation code has only these two limits, so the API accepts them and the mistake was in my test:

```
if ( the_tod->year < TOD_BASE_YEAR )     /* 1988 */
  return RTEMS_INVALID_CLOCK;
if ( the_tod->year > TOD_LATEST_YEAR )   /* 4095 */
  return RTEMS_INVALID_CLOCK;
```

## Sleeping across midnight

When I added checks on the date after waking, they failed as the clock was still on the old day. The test slept for exactly one second worth of clock ticks. The first tick of a sleep is usually already partly over when the sleep starts, so the task can wake a little short of a full second, just before midnight. Gedare [suggested adding one more tick](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1103#note_149240), and that made it reliable:

```diff
-status = rtems_task_wake_after( rtems_clock_get_ticks_per_second() );
+status = rtems_task_wake_after( rtems_clock_get_ticks_per_second() + 1 );
```

## Asserting instead of printing

The old test printed each date and left the comparison to an expected output file. Its lines for the year 2100 were:

```
rtems_clock_set - 23:59:59   12/31/2100 - RTEMS_SUCCESSFUL
rtems_clock_get_tod - 17:31:44   11/24/1964 - RTEMS_SUCCESSFUL
```

So the expected output had the clock going from the end of 2100 to November 1964. Now the program checks the date itself and fails on the spot if it is wrong.

Each block of the test now looks like this:

```
build_time( &time, 2, 28, 2100, 23, 59, 59, 0 );
status = rtems_clock_set( &time );
directive_failed( status, "rtems_clock_set" );
status = rtems_task_wake_after( rtems_clock_get_ticks_per_second() + 1 );
status = rtems_clock_get_tod( &time );
directive_failed( status, "rtems_clock_get_tod" );
rtems_test_assert( time.month == 3 );
rtems_test_assert( time.day == 1 );
```

I had kept the printed lines next to the checks at first, as they are handy when reading the output. Gedare explained that RTEMS prefers tests that [print less and assert more](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1103#note_150089), because printing takes time on a slow serial port and an assert needs nobody to read it.

## The QEMU hang on 32-bit RISC-V

While testing this, every test hung in QEMU on 32-bit RISC-V, on the main branch too. I [posted the register dump](https://users.rtems.org/t/unknown-error-while-running-tests-using-qemu/799) on the forum, where the program counter and the exception address were almost the same, as if the processor was taking an exception inside its own exception handler. Gedare traced it to an earlier commit in the RISC-V startup code. I [ruled out](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5550#note_148532) early interrupts, the exception routing, a timer storm, the stack pointer and the clearing of memory.

The steps I tried were:

| Change | Result |
|---|---|
| Don't enable interrupts early in `bspsmp.c` | Still hangs |
| Route exceptions through `_RISCV_Vector_table` again | Still hangs |
| Don't start the timer interrupt | Still hangs |
| Start the stack at `_end` instead of `_begin` | Still hangs |
| Clear the memory earlier | Still hangs |

The cause was an address check that needed an unsigned comparison. The startup code checks whether a register holds a number below 3, and the register normally holds an address. On this board, addresses start at `0x80000000`, which is a negative number when read as signed 32 bits, so it counted as “below 3”. Because of it the boot code never copied the device tree, and Gedare fixed that in [!1221](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1221). I tested this change on 64-bit RISC-V, which did not have the problem.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
