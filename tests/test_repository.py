"""Check what readers can see in a checkout of the tracked files."""

import posixpath
import re
import subprocess
import traceback
import unittest
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
SUITES = ROOT / "docs/test-suites"
THIRD_PARTY = re.compile(
    r"\.agents/skills/(?:modern-web-guidance|playwright-cli|stride-threat-modelling|"
    r"supabase-postgres-best-practices|vercel-react-best-practices)/"
)


def markdown_index(path, text):
    """Index plain ATX headings and inline links in the project's Markdown subset."""
    anchors, links = set(), []
    previous = 0
    fence = ""
    if not text.endswith("\n"):
        raise AssertionError(f"{path}: missing final newline")
    for number, line in enumerate(text.splitlines(), 1):
        where = f"{path}:{number}"
        if line != line.rstrip():
            raise AssertionError(f"{where}: trailing whitespace")
        if fence:
            if line.strip() == fence:
                fence = ""
            continue
        if marker := re.match(r"^ {0,3}([~]{3,}|`{3,})", line):
            fence = marker[1]
            continue
        if heading := re.match(r"^(#{1,6}) +(.+)", line):
            level = len(heading[1])
            if level > previous + 1 or (previous and level == 1):
                raise AssertionError(f"{where}: inconsistent heading level")
            previous = level
            slug = re.sub(r"[^\w -]", "", heading[2].lower()).replace(" ", "-")
            anchor = slug
            suffix = 0
            while anchor in anchors:
                suffix += 1
                anchor = f"{slug}-{suffix}"
            anchors.add(anchor)
        prose = re.sub(r"`[^`]*`", "", line)
        links.extend((where, link) for link in re.findall(r"\]\(([^)]+)\)", prose))
    if fence:
        raise AssertionError(f"{path}: unclosed code fence")
    if not previous:
        raise AssertionError(f"{path}: missing heading")
    return anchors, links


def check_markdown(documents, tracked):
    indexes = {path: markdown_index(path, text) for path, text in documents.items()}
    for path, (_, links) in indexes.items():
        for where, link in links:
            try:
                url = urlsplit(link)
            except ValueError:
                raise AssertionError(f"{where}: malformed link") from None
            if url.scheme or url.netloc:
                continue
            target = path
            if url.path:
                target = posixpath.normpath(posixpath.join(posixpath.dirname(path), unquote(url.path)))
            if target not in tracked:
                raise AssertionError(f"{where}: link to an untracked file")
            if url.fragment and target in indexes and unquote(url.fragment) not in indexes[target][0]:
                raise AssertionError(f"{where}: missing heading")


class MarkdownTests(unittest.TestCase):
    def test_malformed_link_keeps_target_out_of_traceback(self):
        marker = "synthetic-host"
        docs = {"a.md": f"# A\n[Bad](https://[{marker}]/)\n"}
        try:
            check_markdown(docs, docs)
        except AssertionError:
            diagnostic = traceback.format_exc()
            self.assertIn("a.md:2: malformed link", diagnostic)
            self.assertNotIn(marker, diagnostic)
        else:
            self.fail("Expected a malformed link diagnostic")

    def test_local_and_cross_file_headings(self):
        docs = {
            "a.md": "# A\n[Here](#a) [There](b.md#save-retry-1)\n",
            "b.md": "# B\n## Save, retry\n## Save, retry\n~~~\n[Example](#absent)\n~~~\n",
        }
        check_markdown(docs, docs)
        for link in ("#missing", "b.md#missing", "absent.md"):
            with self.subTest(link=link):
                with self.assertRaisesRegex(AssertionError, "a.md:2:") as error:
                    check_markdown({**docs, "a.md": f"# A\n[Bad]({link})\n"}, docs)
                self.assertNotIn(link, str(error.exception))

    def test_invalid_formatting(self):
        for text in ("# A ", "# A \n", "# A\n### B\n", "# A\n~~~\n"):
            with self.subTest(text=text), self.assertRaises(AssertionError):
                markdown_index("a.md", text)


class RepositoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        cls.tracked = set(paths.decode().split("\0")) - {""}

    def test_private_directories_are_untracked(self):
        for path in self.tracked:
            self.assertNotIn(path.casefold().split("/")[0], {"brainstorming", "prototype"})

    def test_local_markdown_links_use_tracked_files(self):
        documents = {
            path: (ROOT / path).read_text(encoding="utf-8")
            for path in sorted(self.tracked) if path.endswith(".md") and not THIRD_PARTY.match(path)
        }
        check_markdown(documents, self.tracked)

    def test_shared_agent_instructions_and_skills(self):
        self.assertIn("CLAUDE.md", self.tracked)
        self.assertEqual((ROOT / "CLAUDE.md").read_text(encoding="utf-8").strip(),
                         "# Essaynauts agent instructions\n\n@AGENTS.md")
        shared = {p for p in self.tracked if re.fullmatch(r"\.agents/skills/[^/]+/SKILL.md", p)}
        self.assertIn(".agents/skills/sdlc-wiki/SKILL.md", shared)
        entries = {p for p in self.tracked if re.fullmatch(r"\.claude/skills/[^/]+/SKILL.md", p)}
        self.assertEqual(entries, {p.replace(".agents/", ".claude/") for p in shared})
        for path in sorted(shared):
            with self.subTest(path=path):
                source = (ROOT / path).read_text(encoding="utf-8")
                entry = (ROOT / path.replace(".agents/", ".claude/")).read_text(encoding="utf-8")
                header, separator, _ = source.partition("\n---\n")
                self.assertTrue(separator and header.startswith("---\n"))
                self.assertIn(f"name: {Path(path).parent.name}", header.splitlines())
                self.assertRegex(header, r"(?m)^description: \S")
                # An upstream skill must not pre-approve tools for everyone who opens the project.
                header = re.sub(r"(?m)^allowed-tools:.*\n", "", header + "\n").rstrip("\n")
                self.assertNotIn("allowed-tools", header)
                self.assertEqual(entry, header + separator + f"\n# {Path(path).parent.name}\n\n"
                                 f"Read and follow the [shared skill](../../../{path}). "
                                 "Resolve its resources from the shared directory.\n")

    def test_third_party_skills_name_source_and_license(self):
        notice = (ROOT / ".agents/skills/THIRD_PARTY.md").read_text(encoding="utf-8")
        listed = set(re.findall(r"^\| `([a-z-]+)` \| \[[^]]+\]\(https://github\.com/[^)]+/tree/[0-9a-f]{40}/", notice, re.M))
        installed = {p.split("/")[2] for p in self.tracked if THIRD_PARTY.match(p)}
        self.assertEqual(listed, installed)
        licensed = {p.split("/")[2] for p in self.tracked if THIRD_PARTY.match(p) and p.endswith("/LICENSE")}
        # Upstream declares MIT for this skill without supplying a license file.
        self.assertEqual(installed - licensed, {"vercel-react-best-practices"})
        self.assertIn(".agents/skills/stride-threat-modelling/COPYING", self.tracked)
        self.assertEqual(
            {p.split("/")[2] for p in self.tracked if re.fullmatch(r"\.agents/skills/[^/]+/SKILL.md", p)} - installed,
            {"sdlc-wiki"})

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
