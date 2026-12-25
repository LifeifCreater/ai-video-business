import io
import json
import unittest
from unittest.mock import patch

import production_pilot as pilot


class PilotTests(unittest.TestCase):
    def setUp(self):
        self.job = pilot.demo()
        self.cuts = self.job["cuts"]

    def states(self):
        return [r["state"] for r in pilot.plan(self.job)["cuts"]]

    def test_demo_budget_and_keys(self):
        result = pilot.plan(self.job)
        self.assertTrue(result["dryRun"])
        self.assertEqual(self.states(), ["edit_candidate", "retry_candidate",
                                        "image_not_approved", "new_candidate", "over_budget"])
        self.assertEqual(result["committedCredits"], 4)
        self.assertEqual(result["plannedCredits"], 6)
        self.assertEqual(result["remainingCredits"], 0)
        self.assertEqual(result["cuts"][1]["outputKey"], "P1/C2/I2-v1-r2")
        self.assertNotIn("outputKey", result["cuts"][2])

    def test_all_costs_counted_first(self):
        self.cuts.reverse()
        self.job["otherCredits"] = 4
        self.assertEqual(pilot.plan(self.job)["plannedCredits"], 0)
        self.job["budgetCredits"] = 0
        result = pilot.plan(self.job)
        self.assertEqual(result["remainingCredits"], -8)
        self.assertEqual(result["plannedCredits"], 0)

    def test_must_verify_image_and_rights_for_current_version(self):
        self.cuts[0]["rights"]["image"] = [1, 2]
        self.cuts[1]["approved"]["image"] = [20, 1]
        self.cuts[3]["approved"]["verified"] = False
        self.cuts[4]["rights"] = None
        self.assertEqual(self.states(), ["rights_unconfirmed", "image_not_approved",
                                        "image_not_approved", "image_not_approved", "rights_unconfirmed"])

    def test_accepted_run_is_not_necessarily_latest(self):
        self.cuts[0]["attempts"].append({"run": 2, "image": [1, 1], "credits": 1,
                                         "status": "rejected"})
        self.assertEqual(pilot.plan(self.job)["cuts"][0]["outputKey"], "P1/C1/I1-v1-r1")
        self.cuts[0]["attempts"][1]["status"] = "accepted"
        self.assertEqual(self.states()[0], "adoption_conflict")
        self.cuts[0]["attempts"].pop()
        self.cuts[0]["attempts"][0]["image"] = [1, 2]
        self.assertEqual(self.states()[0], "adoption_conflict")

    def test_skip_inflight_review_and_unrequested_retry(self):
        for status in ("running", "review"):
            self.cuts[1]["attempts"][0]["status"] = status
            self.assertEqual(self.states()[1], "in_progress_or_review")
        self.cuts[1]["attempts"][0]["status"] = "rejected"
        self.cuts[1]["retry"] = False
        self.assertEqual(self.states()[1], "check_retry")

    def test_cap_and_unknown_estimate(self):
        self.job["maxAttempts"] = 1
        self.cuts[3]["nextCredits"] = None
        self.assertEqual(self.states()[1], "attempt_limit")
        self.assertEqual(self.states()[3], "missing_estimate")

    def test_invalid_cost_version_and_evidence(self):
        for obj, field, invalid in ((self.job, "budgetCredits", True),
                                    (self.job, "otherCredits", -1),
                                    (self.cuts[0], "image", [1, 0]),
                                    (self.cuts[1], "nextCredits", 0),
                                    (self.cuts[1]["rights"], "verified", "false"),
                                    (self.cuts[0]["approved"], "evidenceId", None)):
            with self.subTest(field=field), patch.dict(obj, {field: invalid}):
                with self.assertRaises(ValueError):
                    pilot.plan(self.job)

    def test_duplicate_cut_or_run(self):
        history = self.cuts[1]["attempts"]
        history.append(history[0])
        with self.assertRaises(ValueError):
            pilot.plan(self.job)
        history.pop()
        self.cuts.append(self.cuts[0])
        with self.assertRaises(ValueError):
            pilot.plan(self.job)

    def test_cli_rejects_unknown_fields_without_echo(self):
        for value in (json.dumps({**self.job, "path": "/private/example"}),
                      '{"project":1,"project":2}', '{"invalid":'):
            with patch("sys.argv", ["pilot"]), patch("sys.stdin", io.StringIO(value)), \
                    patch("sys.stdout", io.StringIO()) as out, patch("sys.stderr", io.StringIO()) as err:
                self.assertEqual(pilot.main(), 2)
                self.assertEqual(out.getvalue(), "")
                self.assertNotIn("/private", err.getvalue())


if __name__ == "__main__":
    unittest.main()
