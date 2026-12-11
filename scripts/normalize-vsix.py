#!/usr/bin/env python3
"""Normalize a trusted, unsigned VSIX for reproducible SHA-256 comparison."""
import argparse
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tempfile
import zipfile

EPOCH = (1980, 1, 1, 0, 0, 0)


def normalize(path: Path, portable: bool = False) -> None:
    fd, scratch = tempfile.mkstemp(prefix=".vsix-normalize-", dir=path.parent)
    os.close(fd)
    try:
        with zipfile.ZipFile(path, "r") as source, zipfile.ZipFile(scratch, "w") as output:
            items = source.infolist()
            names = [item.filename for item in items]
            if len(names) != len(set(names)):
                raise ValueError("Duplicate VSIX entry")
            for item in sorted(items, key=lambda x: x.filename):
                name = item.filename
                entry = PurePosixPath(name)
                if not name or entry.is_absolute() or ".." in entry.parts or "\\" in name:
                    raise ValueError(f"Unsafe VSIX entry path: {name!r}")
                mode = item.external_attr >> 16
                if stat.S_IFMT(mode) not in {0, stat.S_IFREG, stat.S_IFDIR}:
                    raise ValueError(f"Non-regular VSIX entry: {name!r}")
                detail = zipfile.ZipInfo(name, date_time=EPOCH)
                detail.create_system = item.create_system
                detail.external_attr = item.external_attr
                detail.internal_attr = item.internal_attr
                if portable:
                    detail.create_system = 3
                    # Cross-host umasks differ (e.g. 0644 vs 0666); don't remove
                    # actual execute bits. Unexpected special roles fail above.
                    kind = stat.S_IFDIR if item.is_dir() else stat.S_IFREG
                    access = 0o755 if item.is_dir() else (0o644 | (mode & 0o111))
                    detail.external_attr = ((kind | access) << 16) | (0x10 if item.is_dir() else 0)
                    detail.internal_attr = 0
                # ZIP_STORED avoids byte drift between systems using different zlib versions.
                detail.compress_type = zipfile.ZIP_STORED
                with source.open(item, "r") as src, output.open(detail, "w") as dst:
                    shutil.copyfileobj(src, dst)
            output.comment = source.comment
        os.chmod(scratch, stat.S_IMODE(path.stat().st_mode))
        os.replace(scratch, path)
    finally:
        if os.path.exists(scratch):
            os.unlink(scratch)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vsix", type=Path)
    parser.add_argument("--portable", action="store_true", help="Normalize cross-platform ZIP host/umask bits, preserving execute bits")
    args = parser.parse_args()
    normalize(args.vsix, args.portable)
