# Coverity findings in FatFs

Coverity is a static analysis tool. It reads the source without running it, follows the possible paths through the code and reports the ones that look wrong. For the FatFs code used in RTEMS it reported ten defects. I traced each of them through the code to see which ones are real.

A report from such a tool is only a suspicion, as it may describe a path that the program can never take. FatFs is also imported code, so every local change has to be carried over to each new version. That makes it worth fixing only the real ones.

## Results

| Report | Function | Result |
|---|---|---|
| 1668649 | `f_rename()` | **Real.** An error is ignored |
| 1668647 | `f_unlink()` | **Real.** A field is read before it is set |
| 1668645 | `f_mkdir()` | **Real.** A cleanup error is ignored |
| 1668651 | RTEMS code | Real, already fixed in [01f88b05](https://gitlab.rtems.org/rtems/rtos/rtems/-/commit/01f88b058f972420902f825585b14268ab153538) by Sepehr Ganji |
| 1668653 | `f_getcwd()` | False. The unset fields are only used for exFAT, and this path is FAT |
| 1668652 | `f_rename()` | False. The unset field is copied but never used |
| 1668650 | `create_partition()` | False. The value is meant to wrap around to 0 |
| 1668648 | `f_getfree()` | False. The unset fields are not used for FAT12 |
| 1668646 | `get_fileinfo()` | False. At most 12 characters go into 13 slots |
| 1668644 | `get_fat()` | False. The number can wrap, but is not used when it does |

I wrote a report for each and [posted them on the RTEMS forum](https://users.rtems.org/t/regarding-fatfs-coverity-issues-on-rtems/929).

## f_rename(): the drive of the new path is not checked

A FatFs path can start with a drive number, like `0:/notes.txt`. `get_ldnumber()` reads that number and removes it from the path. If there is no such drive, it returns `-1` and leaves the path as it is. `f_rename()` ignored that result:

```
get_ldnumber(&path_new);                        /* result ignored */
res = mount_volume(&path_old, &fs, FA_WRITE);   /* checks the old path only */
...
res = follow_path(&djn, path_new);              /* does not check the drive */
```

`mount_volume()` does check the drive, but only for the old path. Renaming to `9:/notes.txt` without a drive 9 would therefore continue with `9:` still in the path. It now stops with an error:

```diff
+#ifdef __rtems__
+	if (get_ldnumber(&path_new) < 0) {
+		return FR_INVALID_DRIVE;
+	}
+#else
 	get_ldnumber(&path_new);	/* Snip the drive number of new name off */
+#endif
```

## f_unlink(): n_frag is read before it is set

A folder can only be deleted when it is empty, so `f_unlink()` looks inside it first. It prepares a second object, `sdj`, for this:

```
sdj.obj.fs = fs;
sdj.obj.sclust = dclst;
#if FF_FS_EXFAT
if (fs->fs_type == FS_EXFAT) {
    sdj.obj.objsize = obj.objsize;
    sdj.obj.stat = obj.stat;
}
#endif
```

The field `n_frag` is not set here. On an exFAT disk the code can reach a point where it is used:

```
f_unlink()
  dir_sdi(&sdj)
    get_fat(&sdj.obj)
      stat == 2    n_frag is not needed
      stat == 0    reads n_frag, which was never set
```

`get_fat()` uses `n_frag` to decide how to find the next part of the folder, so the decision would depend on whatever was in memory. The fix sets it to 0:

```diff
 #if FF_FS_EXFAT
+#ifdef __rtems__
+	sdj.obj.n_frag = 0;		/* Initialize to avoid reading an uninitialized value */
+#endif
```

The same report also named `objsize` and `n_cont`. `objsize` is set for exFAT, and `n_cont` is only read in a state that this object can't be in, so neither needed a change.

## f_mkdir(): the cleanup result is ignored

Creating a folder reserves space for it first and then adds its name to the parent folder. If the second step fails, `f_mkdir()` gives the space back with `remove_chain()`, whose own result was not checked.

Only one error can be returned, and the first one explains why the folder was not created. So the original error is kept, and the code now states that the other is ignored on purpose:

```diff
+#ifdef __rtems__
+	(void)remove_chain(&sobj, dcl, 0);	/* Could not register, remove the allocated cluster.
+	Keep the original error in res */
+#else
 	remove_chain(&sobj, dcl, 0);		/* Could not register, remove the allocated cluster */
+#endif
```

This does not change the behaviour. It only makes the intention clear.

## The defect in the RTEMS code

Report 1668651 was in the RTEMS part and had been fixed before I looked at it. RTEMS calculates a number for each file from its size, date and time:

```
inode_hash ^= fno->fsize ^ ((uint32_t) fno->fdate << 16) ^ fno->ftime;
```

The date is a 16-bit value. In C, such a value becomes a signed `int` before it is shifted, so a date with its highest bit set would end up in the sign bit. The cast to `uint32_t` avoids that.

## Why the other six are false alarms

- **1668653, `f_getcwd()`** passes on an object where some fields are not set. Those fields are only read for exFAT, and the path in the report is for FAT and FAT32.
- **1668652, `f_rename()`** copies a directory object whose `id` is not set. Copying it is harmless, as `id` is only read by `validate()`, which is not called on this path.
- **1668650, `create_partition()`** contains a check for `n_hd == 0` that Coverity thinks can never be true. `n_hd` is one byte and is doubled in a loop, so after 128 it becomes 256, which wraps to 0 in a byte. The check is there for exactly this case.
- **1668648, `f_getfree()`** is similar to the first one. The unset fields belong to exFAT and the call is inside the FAT12 branch.
- **1668646, `get_fileinfo()`** is reported as writing past the end of `altname`. A short file name has at most 11 characters plus a dot, so 12. The array has 13 places, and the last is for the terminating zero.
- **1668644, `get_fat()`** calculates `objsize - 1`, which wraps around when the size is 0. In that state the result is not used by the branch that follows.

## Where to fix them

As these are bugs in FatFs itself, I first suggested reporting them to its author and taking the fixes from a later version, and Joel Sherrill [agreed that the author should know](https://users.rtems.org/t/regarding-fatfs-coverity-issues-on-rtems/929/4). Gedare Bloom then [suggested doing both](https://users.rtems.org/t/regarding-fatfs-coverity-issues-on-rtems/929/7): fix them locally in RTEMS and send the same fixes to FatFs.

That is why each fix is inside `#ifdef __rtems__`, with the original line kept next to it. Whoever imports the next FatFs version can see exactly what RTEMS changed.

It builds for `sparc/erc32` with the tests, POSIX and SMP enabled, and the merge request is in review.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->

## Links

- Full reports (PDF): [1668649](https://users.rtems.org/uploads/short-url/r3JA8niccyogWBSvyVdvgutgJ6c.pdf), [1668647](https://users.rtems.org/uploads/short-url/k11jILZqiYELxupHq7vDqr31kpY.pdf), [1668645](https://users.rtems.org/uploads/short-url/t23lAXZjWsXQqVMwFe9PGrN968g.pdf)
- Earlier work: [Moving FatFs into contrib](/insights/fatfs-move.html)
