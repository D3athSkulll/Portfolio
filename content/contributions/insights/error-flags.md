# Portable error flags in error.h

RTEMS has a function called `rtems_error()` that prints an error and can also stop the system. It takes the error code and some flags packed into a single number. The flags sit in the high bits, where they can't clash with the code itself:

| Flag | Meaning | Value in 32 bits |
|---|---|---|
| `RTEMS_ERROR_ERRNO` | also print `errno` | `0x40000000` |
| `RTEMS_ERROR_PANIC` | fatal, does not return | `0x20000000` |
| `RTEMS_ERROR_ABORT` | fatal, abort | `0x10000000` |

A call looks like this:

```
if ((fd = open(pathname, O_RDNLY)) < 0) {
  rtems_error(RTEMS_ERROR_ERRNO, "open of '%s' failed", pathname);
  goto failed;
}
```

The flag tells `rtems_error()` to add the text of `errno` to the message. A fourth macro, `RTEMS_ERROR_MASK`, combines all three, so that the function can separate the flags from the code.

## The problem

The header had a formula to calculate these from the size of the type, disabled with `#if 0` and marked “not 16bit-int host clean”. Below it were the three values written by hand, and those were what everyone got.

```
#define RTEMS_ERROR_ERRNO  (1<<((sizeof(rtems_error_code_t) * CHAR_BIT) - 2))
```

The issue is the `1`. In C a plain `1` is an `int`, whatever you plan to store it in. If `int` is 16 bits wide, shifting it by 30 goes past its end, and the C standard calls that “undefined behaviour”. The compiler is then allowed to produce anything. The type on the other side of the assignment doesn't help, as the shift happens first.

The formula itself was fine. It takes the size of the type in bits and subtracts 2, so that the highest bit stays free. The hand-written values avoided the shift, but they assume a 32-bit type.

## The fix

Convert the `1` to the right type before shifting, and the formula becomes safe:

```diff
-#if 0
-/* not 16bit-int host clean */
-#define RTEMS_ERROR_ERRNO  (1<<((sizeof(rtems_error_code_t) * CHAR_BIT) - 2))
-...
-#else
-#define RTEMS_ERROR_ERRNO  (0x40000000)
-#define RTEMS_ERROR_PANIC  (0x20000000)
-#define RTEMS_ERROR_ABORT  (0x10000000)
-#endif
+#define RTEMS_ERROR_BITS (sizeof(rtems_error_code_t) * CHAR_BIT)
+#define RTEMS_ERROR_ERRNO ( (rtems_error_code_t) 1 << ( RTEMS_ERROR_BITS - 2 ) )
+#define RTEMS_ERROR_PANIC (RTEMS_ERROR_ERRNO >> 1)
+#define RTEMS_ERROR_ABORT (RTEMS_ERROR_ERRNO >> 2)
```

The flags now follow the size of the type. On 32-bit systems they come out exactly as before. On 64-bit systems `rtems_error_code_t` is 64 bits wide, so they move up to the high bits there. The unused `#if 0` block is gone.

Shifting right by one is the same as dividing by two, so `PANIC` is the bit below `ERRNO` and `ABORT` is the one below that. The cast has to be inside, directly on the `1`. Written as `(rtems_error_code_t) (1 << 30)`, the shift would still be done on an `int`, and converting the result afterwards would be too late.

`CHAR_BIT`, the number of bits in a byte, comes from `<limits.h>`, so the header includes that now.

## Review

My first version calculated each bit position separately. Gedare Bloom [preferred deriving PANIC and ABORT from ERRNO](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1069#note_143202), which is shorter and shows at a glance that they are neighbours. I had also added a compile-time check that the type has at least 8 bits. He asked [when it could ever fail](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1069#note_143148), and on any system RTEMS runs on, it can't. So that came out.

I checked the change on 32-bit and 64-bit RISC-V under QEMU.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
