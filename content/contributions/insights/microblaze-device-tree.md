# Device tree compiler warnings on MicroBlaze

A “device tree” is a text file that describes the hardware on a board: which devices exist, at what address, and which clock drives them. A program called `dtc` compiles it into the binary form that the operating system reads. Newer versions of `dtc` are stricter, and the file for the MicroBlaze FPGA board started giving nine warnings. RTEMS builds this file for a test called `fdt01`, so they showed up [even in a SPARC build](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5653).

wmthornton-dev [worked out the two rules](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5653#note_154887) behind them.

The warnings looked like this:

```
Warning (spi_bus_bridge): /amba_pl/axi_quad_spi@44a00000:
  node name for SPI buses should be 'spi'
Warning (spi_bus_reg): Failed prerequisite 'spi_bus_bridge'
Warning (clocks_property): /cpus/cpu@0:clocks:
  cell 0 is not a phandle reference
```

The last one was repeated for every device with a clock. They come from `dtc` and not from the C compiler, so they don't stop the build even when warnings are treated as errors.

## Generic node names

```diff
-axi_quad_spi@44a00000 {
+spi@44a00000 {
```

A node should be named after the kind of device and not after the product. The exact model already has its place in the `compatible` line. `dtc` also uses the name to recognise an SPI bus and check it further, so one bad name caused two of the warnings.

## Clock references

Each device says which clock it uses, and the file had plain numbers for that:

```diff
-clk_bus_0@1 {
+clk_bus_0: clk_bus_0@1 {
   phandle = <0x7>;
 };

 timer@41c00000 {
-  clocks = <0x7>;
+  clocks = <&clk_bus_0>;
 };
```

A “phandle” is the number by which one node refers to another. The `0x7` was the correct one, so nothing was broken, but neither `dtc` nor a reader could tell that it meant a clock. With a label in front of the clock and `&clk_bus_0` in the device, the compiler fills in the number itself. The CPU and six devices needed this.

The two clocks and their users are:

| Clock | Old number | Used by |
|---|---|---|
| `clk_cpu` | `0x2` | The processor |
| `clk_bus_0` | `0x7` | DMA, two GPIO blocks, I2C, timer and serial port |

## The test copy and the release note

The `fdt01` test has its own copy of the file in the test suite, and that one [had to be clean](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5837) for the 7.1 release. Both copies got the same change, and the compiled versions stored next to them were generated again. RTEMS stores the compiled tree as a C array in a header, `microblaze-dtb.h`, so that it can be built into the program. If only the text file changes, the board keeps using the old tree.

I ran `fdt01` on `pc686` under QEMU. I don't have a MicroBlaze setup, so the board itself was not tested.

Renaming a node has a side effect, which [Gedare Bloom brought up](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1629#note_164108). An application that looks for `axi_quad_spi@44a00000` by name won't find it any more. The alias `spi0` still works as it was updated along, and the new path is mentioned in the RTEMS 7.1 release notes.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
