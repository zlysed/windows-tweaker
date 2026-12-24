The Linux version now has its own name and logo: **Linux Tweaker**. ❄️🐧

## New
- **New name:** the app is called Linux Tweaker instead of Windows Tweaker.
- **New logo** with a penguin, as the app icon and in the title bar.
- Your settings from the previous Linux version are kept.
- The features are the same as before.

## Download
| File | System |
| --- | --- |
| `Linux-Tweaker-1.1.0-Linux-x86_64.AppImage` | Linux x86_64 |

On Windows? Get your files from [release 1.1.0](https://github.com/zlysed/windows-tweaker/releases/tag/v.1.1.0). On a Mac? Get [Mac Tweaker](https://github.com/zlysed/windows-tweaker/releases/tag/v.1.1.0-mac).

## Run on Linux
```bash
chmod +x Linux-Tweaker-1.1.0-Linux-x86_64.AppImage
./Linux-Tweaker-1.1.0-Linux-x86_64.AppImage
```
Requires FUSE 2 (`libfuse2`, on Ubuntu 24.04 `libfuse2t64`). Tested on Ubuntu 24.04 only. On systems that block unprivileged user namespaces, the app starts without the Chromium sandbox.
