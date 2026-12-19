"""Check public role adapters without loading personal settings."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
ROLES = """product-architect code-reviewer test-engineer security-reviewer
reliability-reviewer documentation-steward product-skeptic ux-reviewer
narrative-editor systems-engineer""".split()


class CrewTests(unittest.TestCase):
    def test_private_settings(self):
        tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        self.assertFalse(any(p.lower().startswith(b".agents/local/") for p in tracked.split(b"\0")))
        for path in (".agents/local/crew.json", ".agents/local/teams/sample.json"):
            self.assertEqual(subprocess.run(["git", "check-ignore", "-q", path], cwd=ROOT).returncode, 0)

    def test_provider_contracts(self):
        roles = json.loads((ROOT / ".agents/crew/roles.json").read_text(encoding="utf-8"))
        self.assertEqual(set(roles), set(ROLES))
        for role in ROLES:
            with self.subTest(role=role):
                description = roles[role]["description"]
                instructions = (f"Read .agents/crew/README.md and apply only the {role} entry "
                                "in .agents/crew/roles.json. Stay read-only.")
                codex = (ROOT / ".codex/agents" / f"{role}.toml").read_text(encoding="utf-8")
                claude = (ROOT / ".claude/agents" / f"{role}.md").read_text(encoding="utf-8")
                self.assertTrue(codex == f'name = "{role}"\ndescription = "{description}"\n'
                                f'developer_instructions = "{instructions}"\n')
                self.assertTrue(claude == f"---\nname: {role}\ndescription: {description}\n"
                                f"tools: Read, Grep, Glob\n---\n\n# {role}\n\n{instructions}\n")
