"""Check what readers can see in a checkout of the tracked files."""

import posixpath
import re
import subprocess
import unittest
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
SUITES = ROOT / "docs/test-suites"


class RepositoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        cls.tracked = set(paths.decode().split("\0")) - {""}

    def test_private_directories_are_untracked(self):
        for path in self.tracked:
            self.assertNotIn(path.casefold().split("/")[0], {"brainstorming", "prototype"})

    def test_local_markdown_links_use_tracked_files(self):
        for path in sorted(self.tracked):
            if not path.endswith(".md"):
                continue
            markdown = (ROOT / path).read_text(encoding="utf-8")
            for link in re.findall(r"\]\(([^)]+)\)", markdown):
                url = urlsplit(link)
                if url.scheme or not url.path:
                    continue
                target = posixpath.normpath(posixpath.join(posixpath.dirname(path), url.path))
                if target not in self.tracked:
                    self.fail(f"{path} links to an untracked file: {target}")

    def test_each_case_has_an_automation_plan(self):
        def case_ids(path):
            return re.findall(r"^\| ([A-Z]+-\d+) \|", path.read_text(encoding="utf-8"), re.M)

        cases = []
        for path in sorted(self.tracked):
            if re.fullmatch(r"docs/test-suites/\d\d-.*\.md", path):
                ids = case_ids(ROOT / path)
                self.assertTrue(ids, path)
                cases.extend(ids)
        self.assertTrue(cases)
        self.assertEqual(len(cases), len(set(cases)))
        self.assertCountEqual(cases, case_ids(SUITES / "automation.md"))
