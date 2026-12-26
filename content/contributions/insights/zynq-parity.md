# Parity handling in the Zynq UART driver

Parity is the simplest error check there is. For each byte sent over a serial line, the sender adds one extra bit so that the number of ones comes out even, or odd, whichever both sides agreed on. If a bit flips on the way, the count no longer matches and the receiver knows.

A program asks for it through two flags in `termios`. `PARENB` turns parity on and `PARODD` picks odd over even. On Xilinx Zynq boards you could set both and still get no parity bit, as rvanderwal [reported](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5554).

## The two bugs

The driver builds a value for the UART's mode register, where parity is a field of three bits:

```diff
-mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_NONE);
-if (term->c_cflag & PARENB) {
-  if (!(term->c_cflag & PARODD)) {
-    mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_ODD);
-  } else {
-    mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_EVEN);
-  }
-}
+if (!(term->c_cflag & PARENB)) {
+  mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_NONE);
+} else if (term->c_cflag & PARODD) {
+  mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_ODD);
+} else {
+  mode |= ZYNQ_UART_MODE_PAR(ZYNQ_UART_MODE_PAR_EVEN);
 }
```

The old code started with “no parity” and then added the real choice on top. But `|=` can only switch bits on, it never switches one off. “No parity” is the value 4 and “odd” is 1:

```
100   no parity, always set first
001   odd, which the old code added when even was requested
101   the top bit is still on, so the UART sends no parity
```

The condition around `PARODD` was also inverted. It picked odd when the program asked for even, and even when it asked for odd. The first bug hid this one, as neither setting ever took effect, so both had to be fixed together.

These are the values of the field in the Zynq hardware, from the driver's header:

| Value | Bits | Mode |
|---|---|---|
| 0 | `000` | Even |
| 1 | `001` | Odd |
| 2 | `010` | Space, the parity bit is always 0 |
| 3 | `011` | Mark, the parity bit is always 1 |
| 4 | `100` | None |

Even parity is 0, so adding it with `|=` changed nothing at all. Together, the old code gave this:

| Program asks for | Old code sets | Result |
|---|---|---|
| No parity | `100` | No parity |
| Odd | `100` \| `000` = `100` | No parity |
| Even | `100` \| `001` = `101` | No parity |

The new code chooses exactly one value. `termios` has no separate flag for even parity. `PARENB` alone means even, and `PARENB` with `PARODD` means odd.

## Testing on hardware

I built it for `aarch64/zynqmp_apu` and wrote a small test program, but couldn't get the UART working under QEMU. Kinsey Moore was [clear that QEMU isn't enough](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1212#note_148852) here anyway, and wmthornton-dev added that driver fixes in RTEMS [have to be tested on real hardware](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1212#note_148988), as there were cases where “what should work” did not.

I didn't have a board, so Kinsey [tested it](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1212#note_150450) with the `termios` test program, which can switch between the parity modes, and it worked as expected. The review also showed that my first version cleared the parity bits when they were [already clear at that point](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1212#note_149528), so that line was removed.

The same bug was in RTEMS 6, so the fix was carried over to that branch in [!1252](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1252).

The file is shared, and both the Zynq-7000 and the newer UltraScale+ boards use this driver, so the fix applies to all of them.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
