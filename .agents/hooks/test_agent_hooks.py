"""Exercise the shared assistant hooks through the commands each tool runs."""

import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CONFIGS = {"claude": ".claude/settings.json", "codex": ".codex/hooks.json"}


def hooks(tool):
    return json.loads((ROOT / CONFIGS[tool]).read_text(encoding="utf-8"))["hooks"]


def command(tool, event):
    (group,) = hooks(tool)[event]
    (hook,) = group["hooks"]
    return hook["command"]


class AgentHookTests(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory(prefix="essaynauts agent ")
        self.addCleanup(fixture.cleanup)
        self.repo = Path(fixture.name) / "repo"
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
        self.env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)
        shutil.copytree(ROOT / ".agents/hooks", self.repo / ".agents/hooks",
                        ignore=shutil.ignore_patterns("__pycache__", "test_*"))
        (self.repo / ".githooks").mkdir()
        shutil.copyfile(ROOT / ".githooks/pre-commit", self.repo / ".githooks/pre-commit")
        self.subdirectory = self.repo / "docs"
        self.subdirectory.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Synthetic test writer")
        self.git("config", "user.email", "writer@example.test")
        self.write_check(passing=True)
        self.git("add", ".")
        self.git("commit", "-qm", "Synthetic baseline")
        self.git("config", "core.hooksPath", ".githooks")

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.repo, env=self.env, check=True, capture_output=True)

    def write_check(self, passing):
        path = self.repo / "tests/test_synthetic.py"
        path.parent.mkdir(exist_ok=True)
        path.write_text("# Changed\nimport unittest\n\n\nclass Check(unittest.TestCase):\n"
                        f"    def test_it(self):\n        self.assertTrue({passing})\n", encoding="utf-8")

    def run_hook(self, tool, event, **payload):
        result = subprocess.run(
            # Claude Code expands this path itself. The native shell shows the commands work without Git Bash.
            command(tool, event).replace("${CLAUDE_PROJECT_DIR}", str(self.repo)), shell=True,
            cwd=self.subdirectory, env=self.env,
            input=json.dumps({"hook_event_name": event, **payload}).encode(), capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout) if result.stdout.strip() else None

    def decision(self, tool, shell_command):
        response = self.run_hook(tool, "PreToolUse", tool_name="Bash", tool_input={"command": shell_command})
        return response and response["hookSpecificOutput"]["permissionDecision"]

    def test_tools_share_events_and_script(self):
        self.assertEqual(hooks("claude").keys(), hooks("codex").keys())
        for event in hooks("claude"):
            with self.subTest(event=event):
                claude = command("claude", event).replace(' -C "${CLAUDE_PROJECT_DIR}"', "")
                self.assertEqual(claude, command("codex", event))
                self.assertIn(".agents/hooks/run.sh", claude)

    def test_session_start_reports_guard_and_hides_preferences(self):
        local = self.repo / ".agents/local/crew.json"
        local.parent.mkdir()
        local.write_text('{"active": "synthetic-private-alias"}', encoding="utf-8")
        for tool in CONFIGS:
            with self.subTest(tool=tool):
                output = self.run_hook(tool, "SessionStart", source="startup")["hookSpecificOutput"]
                self.assertEqual(output["hookEventName"], "SessionStart")
                self.assertIn("commit guard is active", output["additionalContext"])
                self.assertIn("Local crew preferences exist", output["additionalContext"])
                self.assertNotIn("synthetic-private-alias", json.dumps(output))
        self.git("config", "--unset", "core.hooksPath")
        output = self.run_hook("claude", "SessionStart", source="startup")["hookSpecificOutput"]
        self.assertIn("INACTIVE", output["additionalContext"])

    def test_blocks_commits_that_skip_the_guard(self):
        blocked = ("git commit --no-verify -m x", "git commit -nm x", "git commit -an", "git push --no-verify",
                   "cd docs && git commit -n", "git -c core.hooksPath=/dev/null commit -m x",
                   'git -c "core.hooksPath=/dev/null" commit -m x', "git commit '--no-verify' -m x",
                   "git commit -m x \\\n  --no-verify", "git commit -m x `\n  --no-verify",
                   'git commit -m "a; b" --no-verify', "# Don't stage more\ngit commit --no-verify -m 'x'",
                   "git commit --no-verify -F - <<'EOF'\nMessage\nEOF")
        allowed = ("git commit -m 'explain --no-verify'", 'git commit -am "not -n"', "git push -n", "git push",
                   "git commit -uno -m x", 'git -C "a b" commit -m x',
                   "cat > notes.md <<'EOF'\ngit commit --no-verify\nEOF", "git log --grep commit", "echo push")
        spec = importlib.util.spec_from_file_location("agent_hooks", ROOT / ".agents/hooks/agent_hooks.py")
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        for shell_command in blocked:
            with self.subTest(command=shell_command):
                self.assertIn("skips", script.write_problem(shell_command, lambda: True) or "")
        for shell_command in allowed:
            with self.subTest(command=shell_command):
                self.assertIsNone(script.write_problem(shell_command, lambda: True))
        for tool in CONFIGS:
            with self.subTest(tool=tool):
                self.assertEqual(self.decision(tool, blocked[0]), "deny")
                self.assertIsNone(self.decision(tool, allowed[0]))

    def test_blocks_commit_and_push_while_guard_is_inactive(self):
        self.git("config", "--unset", "core.hooksPath")
        for tool in CONFIGS:
            with self.subTest(tool=tool):
                self.assertEqual(self.decision(tool, "git commit -m x"), "deny")
                self.assertEqual(self.decision(tool, "git push"), "deny")
                self.assertEqual(self.decision(tool, "git push -n"), "deny")
                self.assertIsNone(self.decision(tool, "git status"))

    def test_stop_continues_once_for_a_failing_change(self):
        (self.repo / "note.txt").write_text("Uncommitted change\n", encoding="utf-8")
        for tool in CONFIGS:
            with self.subTest(tool=tool):
                self.write_check(passing=True)
                self.assertIsNone(self.run_hook(tool, "Stop", stop_hook_active=False))
                self.write_check(passing=False)
                self.assertEqual(self.run_hook(tool, "Stop", stop_hook_active=False)["decision"], "block")
                self.assertIsNone(self.run_hook(tool, "Stop", stop_hook_active=True))

    def test_ignores_malformed_input_quietly(self):
        for tool in CONFIGS:
            for data in (b"{commit", b'["commit"]'):
                with self.subTest(tool=tool, data=data):
                    shell_command = command(tool, "PreToolUse").replace("${CLAUDE_PROJECT_DIR}", str(self.repo))
                    result = subprocess.run(shell_command, shell=True, cwd=self.subdirectory, env=self.env,
                                            input=data, capture_output=True)
                    self.assertEqual((result.returncode, result.stdout, result.stderr), (0, b"", b""))

    def test_stop_skips_a_clean_checkout(self):
        self.write_check(passing=False)
        self.git("add", ".")
        self.git("-c", "core.hooksPath=", "commit", "-qm", "Synthetic failing baseline")
        self.assertIsNone(self.run_hook("claude", "Stop", stop_hook_active=False))


if __name__ == "__main__":
    unittest.main()
