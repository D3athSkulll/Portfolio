# Shared APIC definitions for the x86 ports

The APIC is the interrupt controller inside every modern x86 processor. Each core has a “Local APIC”, and the operating system uses it to acknowledge interrupts, to find out which core it is running on, and to wake up the other cores. It is controlled through registers at fixed offsets in memory.

RTEMS supports x86 twice, as the 32-bit `i386` port and the 64-bit `x86_64` one. The hardware is the same, but each port had its own list of these registers with its own names. DonutAnees [suggested merging them](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5516).

## Two ways to reach a register

The registers are 32 bits wide and the manuals give their positions in bytes. The PC code did pointer arithmetic with the byte offset, while the 64-bit code treated the registers as an array of 32-bit values. An array index counts elements and not bytes, so the offset has to be divided by four:

```
#define LAPIC_EOI            0xB0
#define LAPIC_OFFSET(val)    ((val) >> 2)
#define LAPIC_REGISTER_EOI   LAPIC_OFFSET(LAPIC_EOI)   /* 0x2C */

bsp_lapic_base[LAPIC_REGISTER_EOI] = LAPIC_EOI_ACK;
```

Both ports now use the array style, with one set of names.

These are the registers that the two ports use the most:

| Register | Offset | Purpose |
|---|---|---|
| `LAPIC_ID` | `0x20` | Number of this core's APIC, in the top 8 bits |
| `LAPIC_EOI` | `0xB0` | “End of interrupt”, written when a handler is done |
| `LAPIC_SPIV` | `0xF0` | Spurious interrupt vector, with the bit that enables the APIC |
| `LAPIC_ESR` | `0x280` | Error status |
| `LAPIC_ICR_LOW`, `LAPIC_ICR_HIGH` | `0x300`, `0x310` | Send an interrupt to another core |

The PC port listed about thirty offsets and flags by name. The 64-bit port had only the few it needed, some of them as plain numbers such as `LAPIC_OFFSET(0x0B0)`. The shared header takes the full list and builds the array indexes from it.

## Where a shared file should live

My first version deleted the `pc386` header and made it include the one from `x86_64`. It built, but Joel Sherrill pointed out that RTEMS code must not [“reach up and over”](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1111#note_146391) into another board's folder, even more so when it belongs to another architecture. Gedare Bloom also noted that a 32-bit port should not be using names that start with [`amd64_`](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1111#note_145144).

The final layout has three files:

```
bsps/include/bsp/apic.h             registers and bits, shared
bsps/i386/include/bsp/i386-apic.h   only for i386
bsps/x86_64/amd64/include/apic.h    only for amd64
```

The architecture headers include the shared one and add what is their own, and the common names start with `bsp_`.

DonutAnees also pointed out that a few macros of the `pc386` header [did not exist in the 64-bit one](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5516#note_144787), so simply deleting it could lose something still in use. The I/O APIC definitions are an example. The I/O APIC is a separate chip that collects interrupts from devices, and only the i386 code uses those names, so they stay in `i386-apic.h`.

The same change also touched the `README.md` of the board. Kinsey Moore found [several mistakes there](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1111#note_150969), including text that had moved into code blocks, and I corrected the formatting in a later version.

## Testing and its limit

Both boards built. The `pc386` test run under QEMU [gave these results](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1111#note_146956):

| Passed | Failed | Timeout | Expected failures | Total |
|---|---|---|---|---|
| 593 | 10 | 54 | 30 | 702 |

For `amd64` I only checked that it builds, as running it needs extra setup (UEFI firmware and a boot image). However, `pc386` stands for the original 386 processor, which has a single core, and in RTEMS 7 it no longer offers the multi-core (SMP) option. I had [asked about this on the forum](https://users.rtems.org/t/error-in-testing-smp-mode-for-pc386-and-amd64-and-other-bsps/763), where frank_k explained that `pc686` is the one to use for SMP.

The multi-core startup code of the PC port was changed here too, and the `pc386` build could not check it. It did break the `pc686` SMP build, which I fixed in [a follow-up](/insights/pc686-smp.html).

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
