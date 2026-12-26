# Handling the B0 baud rate in termios

Baud rate is the speed at which a serial port talks. A program picks one by filling a `termios` structure and calling `tcsetattr()`, and the UART driver then divides its input clock by that number to program the hardware. POSIX also allows a speed of zero, called `B0`. It comes from the days of dial-up modems, where setting it meant “drop the modem control lines and disconnect”. No UART driver in RTEMS supports those lines, so a driver can only ignore the zero, reject it, or end up dividing by it.

Joel Sherrill found this while running CodeSonar, a static analysis tool, on RTEMS. It flagged a possible divide by zero in a driver, and he [opened an issue](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558) asking for every console driver to be checked. One driver had already been fixed on its own by Avi Weiss in [!1216](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1216), for the ARM TMS570, where a baud rate of 0 now makes the function return an error.

## Auditing the drivers

I went through the `set_attributes()` function of the drivers under `bsps/` and followed the baud rate down to where it is used. A driver can fail in three ways here. It can divide without any check, it can hand the value to a vendor library that divides, or it can rely on `_Assert()`, which only exists in debug builds and disappears in the one you ship.

| Where | Needs a guard | Already safe |
|---|---|---|
| [Shared drivers](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149038) | `ns16550.c`, `ns16550-context.c` (assert only) | `z85c30` (falls back to 9600), `versal-uart`, `zynq-uart`, `apbuart` |
| [i386](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149039) | `pc386` | |
| [m68k](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149041) | `uC5282`, `mcf5235`, `mcf5329`, `av5282` | |
| [PowerPC](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149042) | the shared console driver | `ss555`, `gen5200`, `mpc55xxevb`, `tqm8xx` |
| [ARM](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149044) | `imxrt`, `efm32gg11`, `atsam`, `csb337`, `csb336`, `stm32h7`, `stm32u5` | `imx`, `lpc32xx` |

The `av5282` one is the clearest example, with `clock_speed / (32 * baud)` and nothing in front of it. The `imxrt` one is less visible. The driver itself only passes the value to NXP's `LPUART_Init()`, and the division is inside that function, protected only by an assert.

The findings in short:

- **`ns16550`** is used by many boards, so it matters the most. `NS16550_GetBaudDivisor()` divides by the baud rate, and the only check before it was `_Assert(baud_requested != 0)`.
- **`csb337`** replaces `B0` with a fallback speed, but nothing makes sure that the result of that conversion is not zero before it divides.
- **`stm32h7` and `stm32u5`** pass the speed to `UART_SetConfig()` from the vendor library, which calculates the hardware values from it.
- **`zynq-uart`, `versal-uart`, `apbuart` and `imx`** only touch the baud settings when the speed is above zero, so `B0` is ignored.
- **`tqm8xx`** looks at both the input and the output speed and rejects zero with an error.

So even the safe drivers did not agree with each other. The same `tcsetattr()` call was ignored on one board, turned into 9600 on another and refused on a third.

## One central check

The [first plan](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_149051) was one merge request with a commit per board, each returning an error at run time. That means changing about fifteen drivers, many of them for boards that are hard to test, and a new driver could still repeat the mistake.

After a discussion on Discord, Joel [suggested a better place](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5558#note_161370). Every `tcsetattr()` call passes through `rtems_termios_ioctl()` before any driver sees it. So the check goes there, and the drivers never receive a `B0` at all:

```diff
     case TIOCSETA:
     case TIOCSETAW:
     case TIOCSETAF:
+      /*
+       * B0 requests a hangup, which is not supported by this
+       * termios device configuration interface.
+       */
+      if ( cfgetospeed( args->buffer ) == B0 ) {
+        args->ioctl_return = -1;
+        errno = ENOTSUP;
+        break;
+      }
       tty->termios = *(struct termios *) args->buffer;
```

(The cast on `args->buffer` is left out here to keep the line short.)

The three cases are the three flavours of `tcsetattr()`: apply now, apply after the output drains, and apply after also flushing the input. The check runs before the new settings are copied, so a rejected call leaves the terminal exactly as it was. The caller gets `-1` with `errno` set to `ENOTSUP`, which says “this is a valid request, but not one we support”.

This also fixes a problem that checks inside the drivers would have kept. `rtems_termios_ioctl()` stores the new settings first and calls the driver at the end:

```
tty->termios = *(struct termios *) args->buffer;
...
sc = ( *tty->handler.set_attributes )( tty->device_context, &tty->termios )
       ? RTEMS_SUCCESSFUL
       : RTEMS_IO_ERROR;
```

If a driver refuses, the caller gets a general I/O error, and `termios` has already saved a speed that the hardware is not using. With the check at the top neither happens.

## Input speed and tests

A `termios` structure holds two speeds, one for each direction, and only the output one means a hangup. An input speed of `B0` with a normal output speed is still accepted. The `termios01` test covers both cases, and after [Joel's review](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1564#note_162096) it also goes through all four helper functions, `cfgetispeed()`, `cfgetospeed()`, `cfsetispeed()` and `cfsetospeed()`.

The old test looped over every baud rate including `B0` and expected success, so its loop and expected output now start from `B50`. 

The new part of the test does this:

```
cfsetospeed( &attr, B0 );
errno = 0;
sc = tcsetattr( test, TCSANOW, &attr );
rtems_test_assert( sc == -1 );
rtems_test_assert( errno == ENOTSUP );
```

Setting `B0` in the structure itself still works, as `cfsetospeed()` only fills in a field. The error comes when the settings are applied to the device. Two older parts of the test also had to change, because they passed structures whose speed was 0 without meaning to.

I ran it on `x86_64/amd64` with `rtems-test` and on `riscv/rv64imafdc` under QEMU, with this configuration:

```
[DEFAULT]
RTEMS_POSIX_API = True
BUILD_TESTS = True
RTEMS_SMP = True
[x86_64/amd64]
[riscv/rv64imafdc]
```

As callers can see this change, the POSIX Users Guide now explains the `ENOTSUP` under `tcsetattr()`.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- [POSIX: `termios.h`](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/termios.h.html)
