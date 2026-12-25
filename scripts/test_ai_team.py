from __future__ import annotations

import copy
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("team_check", ROOT / "scripts/check-ai-team.py")
assert SPEC is not None and SPEC.loader is not None
checker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checker)


class TeamDefinitionTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / "agents/team-register.json").read_text(encoding="utf-8"))

    def test_register_and_links_are_valid(self):
        self.assertEqual(checker.validate(ROOT, self.data), [])

    def test_eighteen_roles_include_engineering(self):
        self.assertEqual(len(self.data["members"]), 18)
        self.assertEqual(sum(m["new"] for m in self.data["members"]), 9)
        self.assertIn("production_automation_engineer", {m["id"] for m in self.data["members"]})

    def test_future_roles_cannot_displace_active_ones(self):
        self.data["members"][3]["id"] = "future_cpo"
        self.assertTrue(any("Active roster" in e for e in checker.validate(ROOT, self.data)))

    def test_production_cannot_self_assign_customer_decisions(self):
        self.data["assignments"]["customer_success"] = "production_automation_engineer"
        self.assertTrue(any("assignments" in e for e in checker.validate(ROOT, self.data)))

    def test_approved_daily_scope_stays_separate(self):
        cycle = self.data["growthSeoCycle"]
        self.assertEqual(cycle["scope"], "existing_published_FRAMEPACT_pages_only")
        self.assertEqual(cycle["primaryRoleId"], "growth_cro")
        self.assertTrue(cycle["actualExecutorsRequired"])

    def test_yossy_cannot_be_final_approver(self):
        self.data["finalApprover"] = "yossy_ai"
        self.assertIn("finalApprover must be owner", checker.validate(ROOT, self.data))

    def test_yossy_reviewer_is_required(self):
        self.data["ownerCriteriaReviewerId"] = "owner"
        self.assertIn("ownerCriteriaReviewerId must be yossy_ai", checker.validate(ROOT, self.data))

    def test_duplicate_role_is_rejected(self):
        self.data["members"].append(copy.deepcopy(self.data["members"][0]))
        self.assertTrue(any("Duplicate role ID" in e for e in checker.validate(ROOT, self.data)))

    def test_missing_definition_is_rejected(self):
        self.data["members"][-1]["definitionPath"] = "agents/nonexistent-role.md"
        self.assertTrue(any("Missing file" in e for e in checker.validate(ROOT, self.data)))

    def test_path_escape_is_rejected(self):
        self.data["members"][-1]["definitionPath"] = "../../not-allowed.md"
        self.assertTrue(any("escapes repository" in e for e in checker.validate(ROOT, self.data)))

    def test_external_actions_cannot_be_enabled(self):
        self.data["newRoleRuntime"]["externalActionsAllowed"] = True
        self.assertTrue(any("externalActionsAllowed" in e for e in checker.validate(ROOT, self.data)))

    def test_scheduling_cannot_be_silently_enabled(self):
        self.data["newRoleRuntime"]["scheduledTasksCreated"] = True
        self.assertTrue(any("scheduledTasksCreated" in e for e in checker.validate(ROOT, self.data)))

    def test_ai_cannot_be_final_approver(self):
        self.data["finalApprover"] = "coo"
        self.assertIn("finalApprover must be owner", checker.validate(ROOT, self.data))

    def test_private_destination_is_not_disclosed(self):
        self.data["privateOutputRoot"] = "private-location-placeholder"
        self.assertTrue(any("private workspace" in e for e in checker.validate(ROOT, self.data)))

    def test_invalid_payload_does_not_crash(self):
        self.assertEqual(checker.validate(ROOT, []), ["Register must be an object"])


    def test_private_blueprint_is_templates_only(self):
        base = ROOT / "business/team-outputs/blueprint"
        areas = "customers projects production finance sales knowledge decisions reviews".split()
        files = {p.relative_to(base).as_posix() for p in base.rglob("*") if p.is_file()}
        self.assertEqual(files, {"README.md", ".gitignore"} | {f"{a}/template.md" for a in areas})
        for area in areas:
            text = (base / area / "template.md").read_text(encoding="utf-8")
            for field in ("記録許可", "保持期限", "入力根拠ID", "roleId"):
                self.assertIn(field, text)


def load_tests(loader, suite, pattern):
    # The existing team CI entrypoint selects this module only. Wider discovery
    # already finds each pilot's tests and must not run those cases twice.
    if pattern == "test_ai_team.py":
        for module in ("test_production_pilot", "test_prepare_edit",
                       "test_sales_cycle", "test_ceremony_pilot"):
            suite.addTests(loader.loadTestsFromName(module))
    return suite


if __name__ == "__main__":
    unittest.main()
