# Moving FatFs into contrib

FatFs is a small library by ChaN that reads and writes FAT and exFAT, the formats used by most SD cards and pen drives. RTEMS includes it as one of its filesystems. This change moves the library out of the RTEMS source folders and into `contrib/`, the place for imported third-party code.

## The problem

`contrib/` has [a fixed procedure](https://github.com/RTEMS/rtems/blob/main/contrib/README.md) for imported code. The original files come in as one commit without any changes, that commit gets a tag with the version, and changes made for RTEMS follow as separate commits. The source is also listed in a table in the README. Anyone can then compare two versions of the library, or see exactly what RTEMS changed. FatFs R0.16 did not follow that. The imported code and the RTEMS code around it were in one folder:

```
cpukit/libfs/src/fatfs/
    ff.c  ff.h  ffconf.h  ffsystem.c  ffunicode.c     from FatFs
    diskio.c  diskio.h                                from FatFs
    rtems-diskio.c  rtems-fatfs-*.c  rtems-fatfs.h    written for RTEMS
```

When a new FatFs version is released, nothing in this layout says which files to replace and which to keep.

## How the pieces fit together

- **`ff.c`** is the filesystem itself. It handles files, folders and the FAT tables.
- **`diskio.h`** lists the disk read and write functions that FatFs expects each system to provide.
- **`rtems-diskio.c`** provides those functions using the RTEMS block device buffer.
- **`rtems-fatfs-*.c`** connects FatFs to the normal file calls, so a program can `open()` and `read()` a file on a FAT disk.

The first two come from FatFs and move to `contrib/`. The last two belong to RTEMS and stay.

## The change

The nine FatFs files were moved without any edits, so Git keeps their history. One commit imports FatFs R0.16 and a second one switches the RTEMS build over to it.

```
contrib/cpukit/fatfs/              the FatFs library
cpukit/libfs/src/fatfs/            the RTEMS code around it
cpukit/include/rtems/fatfs/        the public header
```

`rtems-fatfs.h` now includes the FatFs headers itself, so the RTEMS files need a single line:

```diff
-#include "ff.h"
-#include "diskio.h"
-#include "rtems-fatfs.h"
+#include <rtems/fatfs/rtems-fatfs.h>
```

Only the FatFs part of the build knows about the new folder. For applications, the headers are installed under `rtems/fatfs`:

```diff
-includes: []
+includes:
+- contrib/cpukit/fatfs
 install:
+- destination: ${BSP_INCLUDEDIR}/rtems/fatfs
+  source:
+  - cpukit/include/rtems/fatfs/rtems-fatfs.h
+  - contrib/cpukit/fatfs/ff.h
+  - contrib/cpukit/fatfs/ffconf.h
+  - contrib/cpukit/fatfs/diskio.h
```

## The discussion

**Which folder.** I first moved the code to `cpukit/contrib`. That is a staging area for third-party code which isn't tracked well enough yet. FatFs was already a clean import, so Gedare Bloom suggested [the top-level `contrib`](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_143306) instead.

**How `cpukit` should include headers from `contrib`.** This took several versions:

1. Add `contrib` to the include path of the whole RTEMS library. Gedare asked [if that is desirable](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_144167), as every file would then see it.
2. Add only the FatFs folder. Kinsey Moore pointed out that [only the files which need it](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_146397) should get that path, through a separate build object.
3. Even then, `#include <ff.h>` is [a very generic name](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_148507) for an installed header.
4. Gedare proposed the design that was merged, [one public header under `rtems/fatfs`](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_149418) with the FatFs headers installed next to it.

**Where exactly in `contrib`.** The code was first in `contrib/fatfs`. As it is used by `cpukit`, it moved to [`contrib/cpukit/fatfs`](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_151209), next to other imported libraries like `zlib` and `jffs2`.

**Other filesystems.** I asked if they should move as well. JFFS2 already had, and the others were [not imported as cleanly](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_143337), so they can't be separated as easily. RTEMS also has an older FAT filesystem of its own, DOSFS. Replacing it with FatFs is being discussed, once FatFs covers everything its users need.

## Testing

I built `sparc/erc32` from scratch, then ran all the `fatfs_*` and `fsfatfs*` tests for `riscv/rv64imafdc` on QEMU and [compared them with the build before the move](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_143448). The results were the same. I also compiled a small program against the installed headers, and [proposed an example](https://gitlab.rtems.org/rtems/rtos/rtems-examples/-/merge_requests/26) for the `rtems-examples` repository.

Gedare then saw `fsfatfsformat01` failing, on the main branch as well. I [looked into it](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1071#note_150948) and the failing check was this one:

```
cluster_size == stat_buff.st_blksize
```

It passes with 512-byte clusters and fails with 4096-byte ones, as `st_blksize` still reports 512. POSIX defines `st_blksize` as the preferred size for reading and writing, which doesn't have to match the cluster size. So the test was too strict and the filesystem was correct.

The next step was to look at the bugs reported inside FatFs, covered in [Coverity findings in FatFs](/insights/fatfs-coverity.html).

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- [Commit 8e54c881: import FatFs R0.16](https://gitlab.rtems.org/rtems/rtos/rtems/-/commit/8e54c881)
- [Commit 99ea420b: move and build changes](https://gitlab.rtems.org/rtems/rtos/rtems/-/commit/99ea420b1b91d191eb602604243f58d6e0db44a5)
- [FatFs home page](http://elm-chan.org/fsw/ff/)
