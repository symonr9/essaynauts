"""Check that each Phase 1 stage cannot close without the cases its tasks cite."""

import re
import unittest
from pathlib import Path


PLAN = Path(__file__).resolve().parents[1] / "docs/phase-1"
STAGE_ROW = re.compile(r"^\| (1[A-H]) [^|]*\|[^|]*\|[^|]*\|([^|]*)\|$", re.M)


def case_ids(text):
    """Return case IDs, expanding ranges such as ED-01 through ED-07."""
    found = set(re.findall(r"\b[A-Z]+-\d{2}\b", text))
    for prefix, first, end_prefix, last in re.findall(
            r"\b([A-Z]+)-(\d{2}) (?:through|to) ([A-Z]+)-(\d{2})\b", text):
        if prefix == end_prefix:
            found.update(f"{prefix}-{number:02}" for number in range(int(first), int(last) + 1))
    return found


def missing_exit_cases(plan, tasks):
    """Map each stage to cases its tasks need but its exit evidence omits."""
    backlog = plan.partition("## Implementation backlog\n")[2].partition("\n## ")[0]
    exits = {stage: case_ids(evidence) for stage, evidence in STAGE_ROW.findall(backlog)}
    sections = re.split(r"^## (1[A-H])\. .*$", tasks, flags=re.M)
    needed = {stage: case_ids(text) for stage, text in zip(sections[1::2], sections[2::2])}
    if not exits or exits.keys() != needed.keys():
        raise AssertionError("Stage tables do not match")
    return {stage: sorted(needed[stage] - exits[stage]) for stage in needed if needed[stage] - exits[stage]}


class PhasePlanTests(unittest.TestCase):
    def test_exit_evidence_covers_task_cases(self):
        plan = (PLAN / "README.md").read_text(encoding="utf-8")
        tasks = (PLAN / "web-app.md").read_text(encoding="utf-8")
        self.assertEqual(missing_exit_cases(plan, tasks), {})

    def test_reports_an_omitted_case_and_expands_ranges(self):
        plan = "## Implementation backlog\n| 1B Writing | 1A | Work | ED-01 through ED-03. |\n"
        tasks = "## 1B. Writing\n| B01 | Work | ED-02 and SAVE-02. |\n"
        self.assertEqual(missing_exit_cases(plan, tasks), {"1B": ["SAVE-02"]})
        with self.assertRaises(AssertionError):
            missing_exit_cases("", tasks)
