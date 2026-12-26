# Removing the SS555 board support

The SS555 is a PowerPC board, and its support package in RTEMS was marked as deprecated in version 6.4. Deprecated means that it still works but is planned for removal. Chris Johns [opened the issue](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5839) to remove it for 7.1.

In RTEMS, the code for one board is called a “board support package” or BSP. It contains everything that the rest of the system can't know: how the board starts, where its memory is, and how its clock, interrupts and serial port work.

## What was removed

A board in RTEMS is referred to in many places besides its own folder. Joel Sherrill [listed the ones outside the main repository](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1630#note_163843).

| Repository | What went away |
|---|---|
| `rtems` | The driver, startup and linker files under `bsps/powerpc/ss555` |
| `rtems` | Its build description, with the options for console, watchdog and baud settings |
| `rtems` | An exception for this board in the `BUILD_LIBDEBUGGER` option |
| `rtems-tools` | Three entries in the lists used by `rtems-test` |
| `rtems-docs` | Its section in the user manual, which only said “TODO” |
| `rtems-release` | Nothing removed, but it is now listed among the boards dropped in 7.1 |

The `BUILD_LIBDEBUGGER` option is on for PowerPC, except for a few boards named one by one, and this was one of them:

```diff
   - powerpc
   - not: bsps/powerpc/mpc55xxevb
   - not: bsps/powerpc/qoriq
-  - not: bsps/powerpc/ss555
   - not: bsps/powerpc/t32mppc
```

`libdebugger` lets a debugger connect to a running RTEMS system. If the line had stayed, the option would refer to a board that no longer exists.

The files in `rtems-tools` matter because `rtems-test` and the build checks go through those lists. The board was named in the list of all PowerPC boards, in the list of boards without multi-core support, and in the list that sorts boards by how well they are supported.

There is no simulator for the SS555, so no test configuration had to be removed. Joel confirmed that [these were all the pieces](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1630#note_163940).

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
