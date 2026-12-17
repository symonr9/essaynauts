import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


HOOK_DIR = Path(__file__).resolve().parent
SYNTHETIC_TOKEN = b"ghp_" + b"TestOnly" * 5


class PreCommitTests(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory(prefix="essaynauts-hook-")
        self.addCleanup(fixture.cleanup)
        self.repo = Path(fixture.name)
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
        self.env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        self.git("init", "-q", check=True)
        self.git("config", "user.name", "Synthetic test writer", check=True)
        self.git("config", "user.email", "writer@example.test", check=True)
        self.git("config", "core.hooksPath", ".githooks", check=True)
        (self.repo / ".githooks").mkdir()
        for name in ("pre-commit", "scan-staged.py"):
            shutil.copyfile(HOOK_DIR / name, self.repo / ".githooks" / name)
        (self.repo / ".githooks/pre-commit").chmod(0o755)

    def git(self, *args, check=False):
        return subprocess.run(
            ["git", *args], cwd=self.repo, env=self.env, capture_output=True, check=check
        )

    def write(self, relative_path, contents):
        path = self.repo / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(contents)

    def commit(self):
        return self.git("commit", "-qm", "Synthetic hook test")

    def assert_blocked(self, reason, private_value=None):
        result = self.commit()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(reason, result.stderr)
        if private_value:
            self.assertFalse(private_value in result.stderr + result.stdout, "The hook exposed fixture data")
        self.assertNotEqual(self.git("rev-parse", "--verify", "HEAD").returncode, 0)

    def test_checks_clean_index_and_allows_placeholder_example(self):
        self.write("notes.md", b"Public summary\n")
        self.write(".env.example", b"API_KEY=REPLACE_ME\nDATABASE_URL=\n")
        self.git("add", "--", "notes.md", ".env.example", check=True)
        self.write("notes.md", SYNTHETIC_TOKEN)
        self.commit().check_returncode()
        self.assertEqual(self.git("show", "HEAD:notes.md", check=True).stdout, b"Public summary\n")

    def test_blocks_exact_staged_token_even_after_worktree_is_clean(self):
        self.write("notes.md", b"Paragraph\n" + SYNTHETIC_TOKEN + b"\n")
        self.git("add", "--", "notes.md", check=True)
        self.write("notes.md", b"Public summary\n")
        self.assert_blocked(b"'notes.md':2 (provider credential)", SYNTHETIC_TOKEN)

    def test_blocks_ignored_paths_even_when_force_added(self):
        shutil.copyfile(HOOK_DIR.parent / ".gitignore", self.repo / ".gitignore")
        for path, reason in (
            ("deploy/.env.production", b"private environment or credential file"),
            ("deploy/.envrc.local", b"private environment or credential file"),
            ("deploy/.aws/credentials", b"private environment or credential file"),
            ("brainstorming/sources/transcript.md", b"private conversation source"),
            ("brainstorming/notes.md", b"private planning material"),
            ("brainstorming/sdlc/plan.md", b"private planning material"),
            ("prototype/preview.png", b"private design material"),
            ("certificates/client.pfx", b"private environment or credential file"),
        ):
            with self.subTest(path=path):
                self.write(path, b"synthetic fixture\n")
                self.git("check-ignore", "--", path, check=True)
                self.git("add", "-f", "--", path, check=True)
                self.assert_blocked(reason)
                self.git("update-index", "--force-remove", "--", path, check=True)

    def test_blocks_literal_and_invalid_environment_examples(self):
        for contents, reason in (
            (b"ANY_SETTING=some-real-looking-value\n", b"environment template must use"),
            (b"\x80\n", b"could not inspect the staged files"),
        ):
            with self.subTest(reason=reason):
                self.write(".env.example", contents)
                self.git("add", "--", ".env.example", check=True)
                self.assert_blocked(reason, contents.strip())

    def test_blocks_conversation_export_and_direct_link_in_other_paths(self):
        private_link = b"https://" + b"chatgpt.com/c/" + b"synthetic-fixture-id"
        for path, contents, reason in (
            ("summary.md", b"## User\nHello\n## Assistant\nWorld\n", b"conversation transcript"),
            ("summary.md", b"Reference: " + private_link, b"conversation link"),
            ("export.json", b'[{"role":"user"},{"role":"assistant"}]', b"conversation transcript"),
        ):
            with self.subTest(reason=reason):
                self.write(path, contents)
                self.git("add", "--", path, check=True)
                self.assert_blocked(reason, private_link)
                self.git("update-index", "--force-remove", "--", path, check=True)

    def test_rejects_unquoted_secret_in_configuration(self):
        value = b"synthetic-passphrase"
        setting_name = b"pass" + b"word"
        self.write("settings.yaml", setting_name + b": " + value + b"\n")
        self.git("add", "--", "settings.yaml", check=True)
        self.assert_blocked(b"literal secret-like assignment", value)

    def test_withholds_a_filename_that_contains_a_token(self):
        path = SYNTHETIC_TOKEN.decode("ascii") + ".md"
        self.write(path, b"Public summary\n")
        self.git("add", "--", path, check=True)
        self.assert_blocked(b"[redacted path] (provider credential)", SYNTHETIC_TOKEN)


if __name__ == "__main__":
    unittest.main()
