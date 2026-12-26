# Documenting exclusive access in iodev

`iodev` is a small framework in RTEMS for device drivers. A program opens the device and sends it commands through `ioctl()` calls. One useful job often needs several of them in a row, for example configure, start and wait. If another task sends its own command in between, the sequence can go wrong.

Two commands exist to prevent that, `RTEMS_IODEV_IOCTL_OBTAIN` and `RTEMS_IODEV_IOCTL_RELEASE`. The documentation described them as “Obtains the iodev device” and “Releases the iodev device”, which leaves open for how long, and against whom. Aaron Nyholm [asked for the use case to be written down](https://gitlab.rtems.org/rtems/rtos/rtems/-/issues/5787).

## Two kinds of locking

Every `ioctl()` call takes a lock while it runs, so a single command is always safe. The lock is a “recursive mutex”, which one task can take several times. It counts how often it was taken and is free again only when the count is back at zero. `OBTAIN` takes it once more and leaves it that way, so the device stays with that task across all its following calls, until it calls `RELEASE`.

```
OBTAIN        the device is yours
  configure
  start       other tasks have to wait
  wait
RELEASE       free for everyone again
```

Waiting for an event needs a closer look, as other tasks should be able to use the device during a long wait. Aaron Nyholm changed that in [!1492](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1492), and its review showed that the purpose of `OBTAIN` was not written down anywhere. The framework releases its own lock while a task waits, otherwise no one could send a command to the device in the meantime. The old text said just that, and a reader could take it to mean that waiting also gives up the exclusive access. It doesn't. Kinsey Moore [suggested a clearer wording](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1581#note_162497), and that is what the header says now:

```
The iodev lock is not held by iodev internals when wait_event is
called so that other IOCTL calls can occur while waiting on an
event. This does not affect exclusive access obtained through
the use of RTEMS_IODEV_IOCTL_OBTAIN.
```

The count explains why both statements are true:

| Step | Count without `OBTAIN` | Count after `OBTAIN` |
|---|---|---|
| Before the wait command | 0 | 1 |
| The command starts and takes the lock | 1 | 2 |
| The framework releases it for the wait | 0, others can use the device | 1, still held |
| The event arrives and it is taken again | 1 | 2 |
| The command ends | 0 | 1 |

Sebastian Huber had [asked about this case](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1492#note_159740), as the release has no effect for a task that used `OBTAIN`. Chris Johns [confirmed that this is intended](https://gitlab.rtems.org/rtems/rtos/rtems/-/merge_requests/1492#note_160053): `OBTAIN` blocks all other access until `RELEASE`, so that a task can complete a sequence of operations.

No code changed here, only the comments for the two commands and for the wait function in `iodev.h`.

## What I learned

<!-- Shivam: write this part yourself. It stays hidden until there is text here. -->
