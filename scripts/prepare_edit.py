"""Local-only staging for approved cuts. stdin JSON; --copy is opt-in."""
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

from production_pilot import plan, record, unique_keys


ROOT = Path(__file__).resolve().parents[1]


def require(ok):
    if not ok:
        raise ValueError("invalid staging conditions")


def local(value, absolute=True):
    require(isinstance(value, str) and value and "\\" not in value and ":" not in value)
    path = Path(value)
    require(path.is_absolute() == absolute and path.anchor in ("", "/"))
    require(path.name and ".." not in path.parts and str(path) == value)
    return path


def check_dir(path):
    require(path.is_dir() and path.resolve(strict=True) == path)
    for base in (path, *path.parents):
        require(not os.path.lexists(base / ".git") and not base.samefile(ROOT))


def digest(path, copy_to=None):
    # Don't follow a symlink, block on a FIFO, or stage hard-linked aliases.
    check_dir(path.parent)
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(path, flags), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_size > 0 and info.st_nlink == 1)
        checksum = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            checksum.update(chunk)
            if copy_to is not None:
                copy_to.write(chunk)
    return checksum.hexdigest()


def prepare(config, copy=False):
    require(os.name == "posix" and type(copy) is bool and isinstance(config, dict))
    record(config, "manifest files source output" + (" backup" if "backup" in config else ""))
    source = local(config["source"])
    check_dir(source)
    destinations = [local(config[k]) for k in ("output", "backup") if k in config]
    for target in destinations:
        check_dir(target.parent)
        require(not os.path.lexists(target))
        require(not any(base.samefile(source) for base in target.parents))
    if len(destinations) == 2:
        a, b = destinations
        require(not (a.parent.samefile(b.parent) and a.name.casefold() == b.name.casefold()))

    cuts = plan(config["manifest"])["cuts"]
    selected = [c for c in cuts if c["state"] == "edit_candidate"]
    files = config["files"]
    require(selected and isinstance(files, dict) and set(files) == {c["outputKey"] for c in selected})
    rows, sources = [], []
    for order, cut in enumerate(selected, 1):
        key = cut["outputKey"]
        entry = files[key]
        record(entry, "file sha256")
        path = source / local(entry["file"], absolute=False)
        suffix = path.suffix.lower()
        require(suffix in (".mov", ".mp4", ".m4v", ".mxf"))
        expected = entry["sha256"]
        require(isinstance(expected, str) and re.fullmatch("[a-f0-9]{64}", expected))
        require(digest(path) == expected)
        name = f"media/{order:04d}_{key.replace('/', '_')}{suffix}"
        rows.append((order, cut["cut"], key, name, expected))
        sources.append(path)

    if copy:
        # Validate the full input first; never merge with a pre-existing directory.
        for target in destinations:
            check_dir(target.parent)
            target.mkdir(mode=0o700)
            (target / "media").mkdir(mode=0o700)
            for path, (_, _, _, name, expected) in zip(sources, rows):
                dest = target / name
                check_dir(dest.parent)
                with dest.open("xb") as output:
                    require(digest(path, output) == expected)
                require(digest(dest) == expected)
        for target in destinations:
            check_dir(target)
            with (target / "edit-list.csv").open("x", encoding="utf-8", newline="") as table:
                writer = csv.writer(table)
                writer.writerow(("order", "cut", "outputKey", "relativeFile", "sha256"))
                writer.writerows(rows)
    return {"dryRun": not copy, "selected": [row[2] for row in rows],
            "skippedCount": len(cuts) - len(rows),
            "verifiedCopies": len(destinations) if copy else 0}


def main():
    try:
        require(sys.argv[1:] in ([], ["--copy"]))
        config = json.load(sys.stdin, object_pairs_hook=unique_keys)
        result = prepare(config, copy=bool(sys.argv[1:]))
    except (OSError, ValueError, RuntimeError, OverflowError, csv.Error):
        print("STAGING_STOPPED: verify input and any partial copies privately", file=sys.stderr)
        return 2
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
