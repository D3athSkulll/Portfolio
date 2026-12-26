# Overflow in the SPARC relocation masks

RTEMS can load a compiled module while the system is running, through a library called `libdl`. The code in a module doesn't know at which address it will end up, so it carries a list of places to patch once that is known. These are called “relocations”, and each type changes a certain number of bits, like 13 or 22 or all 32. For SPARC, `libdl` keeps a table with a mask for each type.

```
static const int reloc_target_bitmask[] = {
#define _BM(x) (~(-(1ULL << (x))))
    0,
    _BM(8),  _BM(16), _BM(32),
```

`_BM(8)` gives `0xff`, eight ones in a row. `_BM(32)` gives `0xffffffff`, which is 4294967295. The table holds `int` though, and the largest number a 32-bit `int` can hold is 2147483647. So it was stored as -1 and the compiler said so each time:

```
warning: overflow in conversion from 'long long unsigned int' to 'int'
changes value from '4294967295' to '-1' [-Woverflow]
```

Joel Sherrill [reported it](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5557). The code came from NetBSD, and he suspected that it was mostly used on 64-bit SPARC there.

The mask is used at the last step of a relocation. The loader calculates the new value, shifts it into position, and replaces only the bits that belong to it:

```
mask = RELOC_VALUE_BITMASK(type);
value >>= RELOC_VALUE_RIGHTSHIFT(type);
value &= mask;
...
*where &= ~mask;     clear the old bits
*where |= value;     put in the new ones
```

A SPARC instruction is 32 bits long and only a part of it is the address. For a type with 22 bits, the other 10 say which instruction it is and must not change. That is why each type needs its own mask.

| Type | Bits | Mask |
|---|---|---|
| `RELOC_8` | 8 | `0x000000ff` |
| `GOT13` | 13 | `0x00001fff` |
| `HI22` | 22 | `0x003fffff` |
| `WDISP30` | 30 | `0x3fffffff` |
| `RELOC_32` | 32 | `0xffffffff` |

Only the 32-bit ones don't fit into an `int`, so the warning came from the three entries that use `_BM(32)`.

## The fix

In memory -1 and 4294967295 are the same 32 ones, but the difference shows when a value is moved into a wider type. A signed -1 fills the new upper bits with ones, and an unsigned value fills them with zeros. A mask is a pattern of bits and has no sign, so it belongs in an unsigned type:

```diff
-static const int reloc_target_bitmask[] = {
-#define _BM(x) (~(-(1ULL << (x))))
+static const uint32_t reloc_target_bitmask[] = {
+#define _BM(x) ((uint32_t)((1ULL << (x)) - 1))
```

The formula is also the more familiar one now. Shift a 1 up by `x` places, subtract 1, and everything below it turns into ones. The shift still happens in 64 bits, because shifting a 32-bit number by 32 is undefined in C.

Three entries in the table were written as a plain `-1`, meaning “all bits”. They are now `(uint32_t)-1`, which C defines as the largest value of the type.

On 32-bit SPARC the masks keep the same bits as before. The change removes the conversion the compiler was warning about.

I built `sparc/leon3` with `-Wpedantic` [before and after](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1219#note_149035), and the warning is gone.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
