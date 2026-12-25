import csv
import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import prepare_edit
import production_pilot


@unittest.skipUnless(os.name == "posix", "Mac/Linux local paths")
class StagingTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.source = self.root / "inputs"
        self.source.mkdir()
        self.output = self.root / "out"
        self.backup = self.root / "backup"
        self.clip = self.source / "dummy.mov"
        self.clip.write_bytes(b"abc")
        self.key = "P1/C1/I1-v1-r1"
        self.entry = {"file": self.clip.name, "sha256": hashlib.sha256(b"abc").hexdigest()}
        self.config = {"manifest": production_pilot.demo(), "source": str(self.source),
                       "output": str(self.output), "files": {self.key: self.entry}}

    def test_default_read_only(self):
        result = prepare_edit.prepare(self.config)
        self.assertEqual(result, {"dryRun": True, "verifiedCopies": 0,
                                  "selected": [self.key], "skippedCount": 4})
        self.assertFalse(self.output.exists())

    def test_backup_and_list(self):
        self.config["backup"] = str(self.backup)
        result = prepare_edit.prepare(self.config, copy=True)
        self.assertEqual(result["verifiedCopies"], 2)
        for dest in (self.output, self.backup):
            with (dest / "edit-list.csv").open(encoding="utf-8") as fp:
                rows = list(csv.DictReader(fp))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["outputKey"], self.key)
            self.assertEqual(rows[0]["sha256"], self.entry["sha256"])
            self.assertEqual((dest / rows[0]["relativeFile"]).read_bytes(), b"abc")
        self.assertEqual(self.clip.read_bytes(), b"abc")
        with self.assertRaises(ValueError):
            prepare_edit.prepare(self.config, copy=True)

    def rejected(self):
        with self.assertRaises((OSError, ValueError)):
            prepare_edit.prepare(self.config, copy=True)
        self.assertFalse(self.output.exists())

    def test_no_substitute_for_rights_or_adoption(self):
        cut = self.config["manifest"]["cuts"][0]
        for change in ({"rights": None}, {"approved": None}, {"retry": True}):
            with patch.dict(cut, change):
                self.rejected()
        self.config["files"]["P1/C2/I2-v1-r2"] = self.entry
        self.rejected()

    def test_unsafe_or_wrong_media(self):
        link = self.source / "link.mov"
        link.symlink_to(self.clip)
        (self.source / "dir").symlink_to(self.source)
        for path in ("../inputs/dummy.mov", str(self.clip), "link.mov", "dir/dummy.mov"):
            with self.subTest(path=path), patch.dict(self.entry, file=path):
                self.rejected()
        with patch.dict(self.entry, sha256="0" * 64):
            self.rejected()
        os.link(self.clip, self.source / "alias.mov")
        self.rejected()

    def test_unsafe_target_and_repo(self):
        self.backup.mkdir()
        link = self.root / "alias"
        link.symlink_to(self.backup)
        for dest in (self.source / "new", self.output, self.backup, link / "new"):
            with patch.dict(self.config, backup=str(dest)):
                self.rejected()
        (self.backup / ".git").touch()
        with patch.dict(self.config, backup=str(self.backup / "new")):
            self.rejected()
        (self.source / ".git").mkdir()
        self.rejected()

    def test_bad_copy_produces_no_list(self):
        with patch("prepare_edit.digest", side_effect=[self.entry["sha256"],
                                                       self.entry["sha256"], "0" * 64]):
            with self.assertRaises(ValueError):
                prepare_edit.prepare(self.config, copy=True)
        self.assertFalse((self.output / "edit-list.csv").exists())

    def test_errors_do_not_print_paths(self):
        self.entry["file"] = "../private_test.mov"
        with patch("sys.argv", ["prepare_edit.py", "--copy"]), \
                patch("sys.stdin", io.StringIO(json.dumps(self.config))), \
                patch("sys.stderr", io.StringIO()) as stderr:
            self.assertEqual(prepare_edit.main(), 2)
            self.assertNotIn("private_test", stderr.getvalue())
            self.assertNotIn(str(self.root), stderr.getvalue())
