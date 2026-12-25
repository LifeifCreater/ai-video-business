"""Fictional offline trials only."""
import unittest

from ceremony_pilot import example, simulate


class CeremonyPilotTests(unittest.TestCase):
    def held(self, data):
        report = simulate(data)
        self.assertEqual(report["status"], "hold")
        self.assertNotIn("handoff", report)
        return report

    def test_changed_start_only_invalidates_one_cut(self):
        data = example("wedding")
        shot = data["shots"][0]
        shot["imageVersion"] = 2
        cuts = self.held(data)["shots"]
        self.assertEqual([c["state"] for c in cuts], ["review_image", "mock_selected"])
        shot["imageApproval"] = cuts[0]["imageRef"]
        self.assertEqual(self.held(data)["shots"][0]["candidates"], [])

    def test_graduation_retries_require_a_specific_valid_selection(self):
        data = example("graduation")
        shot = data["shots"][1]
        attempts = shot["attempts"]
        attempts[0]["quality"] = "face_mismatch"
        self.held(data)
        attempts.append(dict(attempts[0], id=3, reason="face_mismatch", change="restore_face",
                             quality="mock_ok", watermark=False))
        shot["adopt"] = shot["imageApproval"] + ".T3"
        self.assertEqual(self.held(data)["shots"][1]["candidates"], [])
        attempts.append(dict(attempts[1], id=4, reason="missing_mark", change="add_mark", watermark=True))
        candidate = self.held(data)["shots"][1]["candidates"][0]
        self.assertIn("確認用", candidate["text"])
        shot["adopt"] = candidate["ref"]
        report = simulate(data)
        self.assertEqual(report["status"], "quote_draft")
        self.assertEqual(report["handoff"]["selected"][1], candidate["ref"])
        self.assertIsNone(report["handoff"]["ownerMinutes"])

    def test_missing_consent_limits_or_story_approval(self):
        for field, value in (("rights", None), ("maxAttempts", None), ("maxAttempts", 1),
                             ("maxAttempts", True), ("storyApproval", None)):
            with self.subTest(field=field, value=value):
                self.held(dict(example("wedding"), **{field: value}))
        data = example("wedding")
        data["brief"]["message"] = "hope"
        self.assertTrue(all(c["state"] == "review_story" for c in self.held(data)["shots"]))

    def test_no_duplicate_or_unexplained_attempts(self):
        data = example("wedding")
        trials = data["shots"][0]["attempts"]
        trials.append(dict(trials[0], id=2, reason="continuity", change="match_light"))
        with self.assertRaises(ValueError):
            simulate(data)
        trials[1].update(id=3, reason=None, change=None)
        with self.assertRaises(ValueError):
            simulate(data)

    def test_reject_nonfictional_fields_and_contradictions(self):
        for data in (dict(example("wedding"), fictional=False), dict(example("wedding"), name="test")):
            with self.assertRaises(ValueError):
                simulate(data)
        data = example("graduation")
        data["brief"]["scene"] = "entrance"
        with self.assertRaises(ValueError):
            simulate(data)
