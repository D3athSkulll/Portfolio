# Fixing the pc686 SMP build after the APIC refactoring

This is a follow-up to [the shared APIC header](/insights/shared-apic.html). My refactoring there broke one configuration: building `i386/pc686` with `RTEMS_SMP = True` failed with undeclared names: `bsp_lapic_base`, `imps_apic_cpu_map` and `UDELAY`. I opened [an issue for it](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5832) and fixed it.

## What went wrong

The i386 port already had a small set of functions for the Local APIC, the interrupt controller that sits in each core. The multi-core code did not use them everywhere. After my refactoring it was reaching for the registers directly, through names that this port doesn't have.

```diff
 uint32_t _CPU_SMP_Get_current_processor( void )
 {
-  return imps_apic_cpu_map[
-    bsp_lapic_base[LAPIC_REGISTER_ID] >> 24
-  ];
+  return lapic_get_cpu_index(lapic_get_id());
 }
```

This function answers “which core am I on?”. The top 8 bits of the ID register hold the APIC's number, and a table turns that into the core number RTEMS uses. `lapic_get_id()` had been removed in the cleanup, so it is back again.

The three missing names had different reasons:

| Name | What it should have been |
|---|---|
| `bsp_lapic_base` | The shared name for the APIC address. The i386 port calls it `i386_lapic_base`, as its assembly code uses that name |
| `imps_apic_cpu_map` | An old table from APIC number to core number. The port has `i386_lapic_to_cpu_map` for it, reached through functions |
| `UDELAY` | A short delay that is private to `apic.c`, so other files can't call it |

The error appeared only with SMP enabled, as `bspsmp.c` and `smp-imps.c` are compiled only when `RTEMS_SMP` is set.

## Replacing registers with functions

Declaring the missing names would have fixed the build and kept two ways of doing the same thing. So the direct accesses in `smp-imps.c` were replaced with the functions:

| Direct register access | Now |
|---|---|
| Set the enable bit in the spurious interrupt register | `lapic_enable()` |
| Write 0 to the error register and read it back | `lapic_clear_errors()` |
| Write to the end-of-interrupt register | `lapic_send_eoi()` |
| Read the ID register and shift by 24 | `lapic_get_id()` |
| Set up the APIC of the first core | `lapic_initialize()` |

Two more things went away. One was a second copy of the “INIT” sequence. To start another core, an x86 processor sends it an INIT message and then a STARTUP message with the address to begin from, and the INIT part was there twice. The other was an old workaround where the APIC address pointed at a dummy variable until the real one was known.

## How a second core starts

This is what the code does for each additional core, and where the functions fit in:

1. Copy a small startup program to an address below 1 MB, as a new core begins in 16-bit mode and can't reach anything higher.
2. Write into it the address of the C function to run, the stack to use and the memory segment table.
3. Clear old errors with `lapic_clear_errors()`.
4. Call `lapic_reset_and_start_ap()`. It sends INIT, waits, takes INIT back, waits again, and then sends STARTUP twice with the page number of the startup program.
5. Wait until the new core clears a field in that program, which shows that it is running.
6. On the new core, enable its own APIC with `lapic_enable()`.

Before the change, `boot_cpu()` sent its own INIT messages and then called a function that sent them again. Now only the function does it. Very old APICs don't know the STARTUP message, and for those `lapic_reset_ap()` sends only the INIT part.

The first core is set up by `lapic_initialize()`, which stores the APIC address, enables it and records the core in both tables. It is called in both places that detect processors, the normal one that reads the table provided by the BIOS and a “force” mode for machines without that table.

## Testing

I built every board that shares the code, with SMP on and off: `pc386`, `pc486`, `pc586`, `pc686`, `pcp4`, `amd64` and `amd64efi`.

The `pc686` test run gave [692 passes in the log of 778 tests](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1602#note_162958), with 28 failures and 26 expected failures. `rtems-test` hung at the end without printing its summary, so these numbers are counted from its log. Joel Sherrill also ran the test suite and posted the results [with SMP](https://lists.rtems.org/pipermail/build/2026-November/079024.html) and [without](https://lists.rtems.org/pipermail/build/2026-November/079025.html).

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
