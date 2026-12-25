"""Synthetic aggregates only."""
import io
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date
from unittest.mock import patch

import sales_cycle as cycle


def sample():
    row = dict(views=120, consultations=6, qualified=4, quotes=3, purchases=2,
               salesYen=30000, feesYen=5000, directCostsYen=4000, ownerMinutes=420)
    return dict(channel="coconala", product="P-001", changeOn="2025-04-01",
                through="2025-04-30",
                before=dict(row, start="2025-01-01", end="2025-03-31"),
                after=dict(row, start="2025-04-01", end="2025-04-30", views=60))


class SalesCycleTests(unittest.TestCase):
    def test_comparison(self):
        report = cycle.analyze(sample())
        self.assertEqual(report["before"]["contributionYen"], 21000)
        self.assertEqual(report["before"]["yenPerOwnerHour"], 3000)
        self.assertEqual(report["delta"]["consultPerViewPp"], 5)
        self.assertEqual(report["delta"]["ownerMinutesPer30Days"], 280)
        self.assertEqual(report["delta"]["contributionPer30DaysYen"], 14000)

    def test_unknown_not_zero(self):
        data = sample()
        data["after"].update(qualified=0, feesYen=None, ownerMinutes=0, quotes=None)
        report = cycle.analyze(data)
        self.assertEqual(report["after"]["qualifiedPerViewPct"], 0)
        self.assertIsNone(report["delta"]["purchasePerQuotePp"])
        self.assertIsNone(report["after"]["contributionYen"])
        self.assertIsNone(report["after"]["yenPerOwnerHour"])
        self.assertIn("欠測", report["nextCheck"])

    def test_baseline_only_and_distinct_routes(self):
        data = dict(sample(), after=None, through="2025-03-31")
        report = cycle.analyze(data)
        self.assertIsNone(report["delta"])
        self.assertNotEqual(report["route"], cycle.analyze(dict(data, channel="framepact"))["route"])

    def test_invalid_inputs(self):
        for key, value in (("views", -2), ("feesYen", True), ("quotes", 1),
                           ("qualified", 7), ("end", "2025-04-29"), ("customer", "test")):
            data = sample()
            data["after"][key] = value
            with self.subTest(field=key), self.assertRaises(ValueError):
                cycle.analyze(data)
        for data in (dict(sample(), channel="all"), dict(sample(), through="2025-04-28")):
            with self.assertRaises(ValueError):
                cycle.analyze(data)
        with self.assertRaises(ValueError):
            cycle.analyze(sample(), today=date(2025, 4, 30))

    def test_sales_require_a_possible_purchase(self):
        data = sample()
        data["after"].update(purchases=0)
        with self.assertRaises(ValueError):
            cycle.analyze(data)
        data["after"].update(salesYen=0, feesYen=0)
        self.assertEqual(cycle.analyze(data)["after"]["contributionYen"], -4000)

    def test_reject_duplicate_channels_without_echo(self):
        raw = '{"channel":"dummy-sensitive","channel":"framepact"}'
        out, err = io.StringIO(), io.StringIO()
        with patch("sys.stdin", io.StringIO(raw)), redirect_stderr(err), redirect_stdout(out):
            self.assertEqual(cycle.main(), 2)
        self.assertNotIn("dummy-sensitive", err.getvalue())
        self.assertEqual(out.getvalue(), "")
