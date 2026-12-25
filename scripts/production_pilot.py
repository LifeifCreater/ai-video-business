"""Offline shot preflight. No asset access, persistence, generation or billing."""
from __future__ import annotations

import json
import sys


def record(obj, fields):
    if not isinstance(obj, dict) or set(obj) != set(fields.split()):
        raise ValueError("invalid fields")


def number(value, minimum=1):
    if type(value) is not int or not minimum <= value <= 999_999_999:
        raise ValueError("invalid integer")
    return value


def image(value):
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError("invalid image reference")
    return [number(v) for v in value]


def validate_cut(cut):
    record(cut, "id image approved rights attempts retry nextCredits")
    number(cut["id"])
    image(cut["image"])
    for key in ("approved", "rights"):
        proof = cut[key]
        if proof is not None:
            record(proof, "image verified evidenceId")
            image(proof["image"])
            number(proof["evidenceId"])
            if type(proof["verified"]) is not bool:
                raise ValueError("invalid verification")
    if type(cut["retry"]) is not bool or not isinstance(cut["attempts"], list):
        raise ValueError("invalid attempt data")
    if cut["nextCredits"] is not None:
        number(cut["nextCredits"])
    for ordinal, attempt in enumerate(cut["attempts"], 1):
        record(attempt, "run image status credits")
        if number(attempt["run"]) != ordinal:
            raise ValueError("duplicate or missing attempt")
        image(attempt["image"])
        number(attempt["credits"], minimum=1 if attempt["status"] == "running" else 0)
        if attempt["status"] not in ("running", "review", "rejected", "accepted"):
            raise ValueError("invalid attempt status")


def classify(cut, limit, remaining):
    current = cut["image"]
    attempts = cut["attempts"]
    for key, reason in (("approved", "image_not_approved"), ("rights", "rights_unconfirmed")):
        proof = cut[key]
        if not proof or proof["verified"] is not True or proof["image"] != current:
            return reason
    if any(a["status"] in ("running", "review") for a in attempts):
        return "in_progress_or_review"
    accepted = [a for a in attempts if a["status"] == "accepted"]
    if accepted:
        if len(accepted) != 1 or accepted[0]["image"] != current or cut["retry"]:
            return "adoption_conflict"
        return "edit_candidate"
    if bool(attempts) != cut["retry"]:
        return "check_retry"
    if len(attempts) >= limit:
        return "attempt_limit"
    if cut["nextCredits"] is None:
        return "missing_estimate"
    if cut["nextCredits"] > remaining:
        return "over_budget"
    return "retry_candidate" if attempts else "new_candidate"


def plan(job):
    record(job, "schemaVersion project budgetCredits otherCredits maxAttempts cuts")
    if number(job["schemaVersion"]) != 1:
        raise ValueError("unknown schema")
    project = number(job["project"])
    budget = number(job["budgetCredits"], minimum=0)
    committed = number(job["otherCredits"], minimum=0)
    limit = number(job["maxAttempts"])
    cuts = job["cuts"]
    if not isinstance(cuts, list) or not cuts:
        raise ValueError("empty cuts")
    # Account for all existing costs and reservations before planning any new shot.
    seen = set()
    for cut in cuts:
        validate_cut(cut)
        if cut["id"] in seen:
            raise ValueError("duplicate cut")
        seen.add(cut["id"])
        committed += sum(a["credits"] for a in cut["attempts"])

    remaining = budget - committed
    rows = []
    for cut in cuts:
        state = classify(cut, limit, remaining)
        row = {"cut": cut["id"], "state": state}
        if state == "edit_candidate":
            version = next(a["run"] for a in cut["attempts"] if a["status"] == "accepted")
        elif state in ("new_candidate", "retry_candidate"):
            remaining -= cut["nextCredits"]
            version = len(cut["attempts"]) + 1
        else:
            rows.append(row)
            continue
        asset, revision = cut["image"]
        row["outputKey"] = f"P{project}/C{cut['id']}/I{asset}-v{revision}-r{version}"
        rows.append(row)
    return {"dryRun": True, "committedCredits": committed,
            "plannedCredits": budget - committed - remaining,
            "remainingCredits": remaining, "cuts": rows}


def demo():
    """Fictional IDs and credit units, never production evidence."""
    def cut(shot, status=None):
        ref = [shot, 1]
        history = [{"run": 1, "image": ref, "status": status, "credits": 2}] if status else []
        return {"id": shot, "image": ref,
                "approved": {"image": ref, "verified": True, "evidenceId": 100 + shot},
                "rights": {"image": ref, "verified": True, "evidenceId": 200 + shot},
                "attempts": history, "retry": status == "rejected", "nextCredits": 3}

    return {"schemaVersion": 1, "project": 1, "budgetCredits": 10,
            "otherCredits": 0, "maxAttempts": 2,
            "cuts": [cut(1, "accepted"), cut(2, "rejected"),
                     {**cut(3), "approved": None}, cut(4), cut(5)]}


def unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate field")
    return result


def main():
    args = sys.argv[1:]
    if args not in ([], ["--demo"]):
        print("Usage: production_pilot.py [--demo] (default: JSON stdin)", file=sys.stderr)
        return 2
    try:
        job = demo() if args else json.load(sys.stdin, object_pairs_hook=unique_keys)
        result = plan(job)
    except (OSError, ValueError, RecursionError):
        print("INVALID_MANIFEST: check fields, IDs, versions and credit values", file=sys.stderr)
        return 2
    print(json.dumps({"example": bool(args), **result}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
