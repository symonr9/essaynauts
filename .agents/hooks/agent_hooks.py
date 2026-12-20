"""Shared session, commit and completion hooks for Claude Code and Codex.

The hooks remind and check. They never edit files, change Git settings or send data.
The Git pre-commit guard and CI remain the enforced checks.
"""

import json
import os
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
GUARD_COMMAND = "git config --local core.hooksPath .githooks"
CHECK_COMMAND = "python -B -m unittest discover -s tests"
CHECK_SECONDS = 60
# Git aliases can export repository variables that would redirect nested Git commands.
ENV = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}

HEREDOC = re.compile(r"(<<-?\s*(['\"]?)(\w+)\2[^\n]*)\n(?:.*?\n)??\s*\3(?=\s|$)", re.S)
COMMENT_LINE = re.compile(r"(?m)^\s*#[^\n]*")
CONTINUED_LINE = re.compile(r"[\\`]\r?\n")
SIMPLE_WORD = re.compile(r"[\w./=:-]+")
QUOTED = re.compile(r"\"(?:\\.|[^\"\\])*\"|'[^']*'")
GIT_WRITE = re.compile(
    r"\bgit(?:\.exe)?(?P<options>(?:\s+(?:-[cC]\s+\S+|-\S+))*)\s+(?P<action>commit|push)\b(?P<rest>[^;&|\n]*)"
)
SKIPS_GUARD = re.compile(r"\s--no-verify\b")
SHORT_SKIP = re.compile(r"\s-[aeopqsvz]*n")

INSTRUCTIONS = """Essaynauts session checklist. AGENTS.md is the full contract.
- Phase 1 work continues at docs/phase-1/stage-1f.md. Use the definition of done and status words in stage-1a.md.
- Use the matching skill in .agents/skills before starting. modern-web-guidance comes before any HTML, CSS or client code,
  stride-threat-modelling before a trust boundary change, vercel-react-best-practices before React and playwright-cli before
  browser tests.
- Use a fresh read-only crew reviewer at each significant phase boundary. Follow .agents/crew/README.md.
- Before finishing edits, run the repository checks and the sdlc-wiki skill. End with its one-line wiki result."""


def git(*args):
    return subprocess.run(
        ["git", *args], cwd=ROOT, env=ENV, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )


def guard_active():
    return (git("config", "--get", "core.hooksPath").stdout.strip() == ".githooks"
            and (ROOT / ".githooks/pre-commit").is_file())


def session_start(_event):
    lines = [INSTRUCTIONS]
    if guard_active():
        lines.append("- The commit guard is active.")
    else:
        lines.append("- The commit guard is INACTIVE in this checkout. Before the first commit, read docs/git-safety.md, "
                     f"then run `{GUARD_COMMAND}` unless another hook directory is configured.")
    if (ROOT / ".agents/local/crew.json").is_file():
        lines.append("- Local crew preferences exist. In private chat, follow .agents/crew/setup.md to load them when you "
                     "use a reviewer. Keep them out of files, commits and shared output.")
    return {"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": "\n".join(lines)}}


def plain_command(command):
    """Drop message text while keeping quoted options and continued lines visible."""
    def unquote(match):
        text = match[0][1:-1]
        return text if SIMPLE_WORD.fullmatch(text) else "''"

    command = COMMENT_LINE.sub("", HEREDOC.sub(r"\1", command))
    return QUOTED.sub(unquote, CONTINUED_LINE.sub(" ", command))


def write_problem(command, active):
    """Explain why a commit or push should stop, or return None."""
    for match in GIT_WRITE.finditer(plain_command(command)):
        rest = match["rest"]
        skipped = SKIPS_GUARD.search(rest) or (match["action"] == "commit" and SHORT_SKIP.search(rest))
        if skipped or "core.hookspath" in match["options"].lower():
            return "This command skips the Essaynauts commit guard. Run it without the bypass."
        if not active():
            return ("The Essaynauts commit guard is inactive. Tell the user, read docs/git-safety.md, then run "
                    f"`{GUARD_COMMAND}` as a separate command unless another hook directory is configured.")
    return None


def pre_tool(event):
    command = (event.get("tool_input") or {}).get("command") or ""
    if isinstance(command, list):
        command = " ".join(map(str, command))
    reason = write_problem(command, guard_active)
    if reason is None:
        return None
    return {"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}}


def stop(event):
    # One continuation is enough. Repeating it could trap the session.
    if event.get("stop_hook_active") or not git("status", "--porcelain").stdout.strip():
        return None
    try:
        result = subprocess.run(
            [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests"],
            cwd=ROOT, env=ENV, stdin=subprocess.DEVNULL, capture_output=True, timeout=CHECK_SECONDS)
        outcome = None if result.returncode == 0 else "fail"
    except subprocess.TimeoutExpired:
        outcome = "did not finish"
    if outcome is None:
        return None
    return {"decision": "block", "reason": (
        f"The repository checks {outcome} with the current changes. Run `{CHECK_COMMAND}` and fix what this task caused. "
        "If the task is read-only or the failure is unrelated, leave the files alone and report it.")}


def main():
    handler = {"session-start": session_start, "pre-tool": pre_tool, "stop": stop}[sys.argv[1]]
    raw = sys.stdin.buffer.read().decode("utf-8-sig", "replace")
    try:
        event = json.loads(raw) if raw.strip() else {}
    except ValueError:
        event = None
    if not isinstance(event, dict):
        return  # A changed client format must not block work or print its input.
    if response := handler(event):
        print(json.dumps(response))


if __name__ == "__main__":
    main()
