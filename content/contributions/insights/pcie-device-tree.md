# PCIe memory mappings from the device tree

Before a processor can talk to a device, the memory management unit (MMU) has to know that the device's addresses exist. Touch an address that isn't mapped and the CPU raises a “data abort”. For PCIe on the Xilinx ZynqMP, RTEMS had three address ranges written straight into a table, switched on by a build option called `ZYNQMP_MMU_PCIE_ENABLE`.

A “device tree” is the usual way around such hardcoding. It is a data file that describes the hardware on a board, and Linux and FreeBSD use the same format. The PCIe entry already lists which address windows it uses, so RTEMS can read them at boot and map them with `aarch64_mmu_map()`. That is what [the issue](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5510) asked for.

The three ranges in the old table were:

| Range | Size | Used for |
|---|---|---|
| `0xe0000000` to `0xf0000000` | 256 MB | PCIe memory, low window |
| `0x600000000` to `0x800000000` | 8 GB | PCIe memory, high window |
| `0x8000000000` to `0xc000000000` | 256 GB | PCIe high window, with the configuration space at its start |

They came in through [!1073](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1073) by Aaron Nyholm, as an option that was off by default. In its review Kinsey Moore asked why this can't be done at run time once the need is known, and that question became the issue.

## Decoding the node

This is the node that now ships in the board's device tree:

```
pcie@fd0e0000 {
  compatible = "xlnx,nwl-pcie-2.11";
  reg = <0x00 0xfd0e0000 0x00 0x1000>,
        <0x00 0xfd480000 0x00 0x1000>,
        <0x80 0x00000000 0x00 0x10000000>;
  reg-names = "breg", "pcireg", "cfg";
  ranges = <0x02000000 0x00 0xe0000000
            0x00 0xe0000000
            0x00 0x10000000>,
           <0x43000000 0x06 0x00
            0x06 0x00
            0x02 0x00>;
  #address-cells = <0x03>;
  #size-cells = <0x02>;
};
```

Everything in it is a 32-bit number called a “cell”, and the node itself says how to group them. Each row of `ranges` has three parts:

```
0x02000000 0x00 0xe0000000   PCI address   3 cells (#address-cells)
0x00 0xe0000000              CPU address   2 cells (from the parent)
0x00 0x10000000              size          2 cells (#size-cells)
```

The MMU needs the last two, so the first row becomes 256 MB at `0xe0000000` and the second 8 GB at `0x600000000`. The code reads the cell counts from the tree instead of assuming 3, 2 and 2, and joins two 32-bit cells into one 64-bit address. If the node is missing or looks wrong, it falls back to the old three ranges.

At boot, the new function `zynqmp_pcie_init()` goes through these steps:

1. Get the device tree with `bsp_fdt_get()`.
2. Find the node by its `compatible` string, `xlnx,nwl-pcie-2.11`.
3. Read the number of address and size cells from the node and from its parent.
4. Check that `ranges` and `reg` exist and that their lengths are a whole number of entries.
5. Find the `cfg` entry through `reg-names` and map it.
6. Map every entry of `ranges`.

If anything fails from step 2 to 5, it maps the three old ranges instead. All mappings use `AARCH64_MMU_DEVICE`, which tells the processor not to cache or reorder accesses the way it does for normal memory, as reading a device register can have side effects.

As the ranges are now decided at boot, the table entries and the `ZYNQMP_MMU_PCIE_ENABLE` option were removed.

## The missing configuration space

The first tests ran on QEMU, with the PCIe node and without it, and both booted. On real hardware, Aaron [got a crash at boot](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_160583):

```
Data Abort taken without a change in Exception level
FAR = 0x0000008000000020
```

`FAR` is the address that caused the fault. It lies just past `0x8000000000`, the place where PCIe keeps its “configuration space”, the area used to find out which devices are plugged in. The old table had mapped it. The new code read only `ranges`, while this address is listed in `reg` under the name `cfg`.

So the parser now looks up `cfg` in `reg-names`, takes the matching entry of `reg` and maps that as well. Aaron [tested it again](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_160633) on an AXU2CGB board with a PCIe switch and an FPGA behind it, and it worked.

The two other areas in `reg`, `breg` and `pcireg`, were already covered by the board's normal memory table. `cfg` was the only one missing. The QEMU runs had not accessed that address, so only the hardware test showed the problem.

## The design discussion

RTEMS has no common way of using device trees yet, and Chris Johns was worried that this would [become yet another approach](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5510#note_145102). These points settled it. The change stays inside the ZynqMP code. The node follows the [upstream Linux format](https://github.com/Xilinx/linux-xlnx/blob/master/Documentation/devicetree/bindings/pci/xlnx%2Cnwl-pcie.yaml), so it doesn't define a new one. And as [Chris asked](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_160452), the node was added to the device tree that comes with the board, so existing users don't lose their PCIe mapping. I also explained the design in one of the project meetings.

## Review and testing

The review changed the code in several ways:

- Chris Johns asked for [a function of its own, a check for a missing device tree and an example of the node](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_145095) in a comment. Without the check, a board without a device tree would crash at boot.
- He also asked whether it [breaks existing users](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_145096), which led to the fallback.
- Aaron asked for the node to [match Linux and FreeBSD](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_147215). My earlier version looked for a different `compatible` string and parsed a simpler layout, so the parser was changed to read the cell counts.
- Gedare Bloom asked for tests [with and without PCIe](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1116#note_151479), as at first only the fallback had been run.

| Test | Result |
|---|---|
| QEMU, device tree without the PCIe node | Fallback used, `hello.exe` and `smp01.exe` pass |
| QEMU, device tree with the PCIe node | Node found and parsed |
| ZynqMP hardware, first version | Data abort at `0x8000000020` |
| QEMU, after the fix | `cfg` parsed as `0x8000000000`, size `0x10000000` |
| AXU2CGB board with PCIe switch and FPGA endpoint | Works |

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- [The review comment that started it](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1073#note_143401)
- [Linux binding for the ZynqMP PCIe controller](https://github.com/Xilinx/linux-xlnx/blob/master/Documentation/devicetree/bindings/pci/xlnx%2Cnwl-pcie.yaml)
