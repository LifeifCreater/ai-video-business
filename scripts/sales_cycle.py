"""Offline, one channel and one service per run. See agents/sales-cycle.md."""
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone


METRICS = {"views", "consultations", "qualified", "quotes", "purchases",
           "salesYen", "feesYen", "directCostsYen", "ownerMinutes"}
FIELDS = {"channel", "product", "changeOn", "through", "before", "after"}
ROUTES = {"coconala": "ココナラ内の該当出品・見積相談",
          "framepact": "公式サイト内の該当サービス・相談フォーム"}


def require(condition):
    if not condition:
        raise ValueError("invalid aggregate")


def ratio(n, d, scale=1):
    return None if n is None or not d else scale * n / d


def summarize(row, start, days):
    require(type(row) is dict and set(row) == METRICS | {"start", "end"})
    require(row["start"] == start.isoformat()
            and row["end"] == (start + timedelta(days=days - 1)).isoformat())
    require(all(v is None or (type(v) is int and 0 <= v <= 10**15)
                for k, v in row.items() if k in METRICS))
    # Only linked, deduplicated cases taking the quote route are counted.
    steps = [row[k] for k in ("views", "consultations", "quotes", "purchases")]
    known = [v for v in steps if v is not None]
    require(known == sorted(known, reverse=True))
    views, leads, quotes, orders = steps
    qualified = row["qualified"]
    require(qualified is None or all(v is None or qualified <= v for v in (views, leads)))
    sales, fees, costs = (row[k] for k in ("salesYen", "feesYen", "directCostsYen"))
    # Revenue and orders refer to the very same linked cohort.
    require(not sales or 0 not in known)
    profit = None if None in (sales, fees, costs) else sales - fees - costs
    return {
        **row,
        "consultPerViewPct": ratio(leads, views, 100),
        "qualifiedPerViewPct": ratio(qualified, views, 100),
        "quotePerConsultPct": ratio(quotes, leads, 100),
        "purchasePerQuotePct": ratio(orders, quotes, 100),
        "purchasePerViewPct": ratio(orders, views, 100),
        "contributionYen": profit,
        "yenPerOwnerHour": ratio(profit, row["ownerMinutes"], 60),
        "qualifiedPer30Days": ratio(qualified, days, 30),
        "contributionPer30DaysYen": ratio(profit, days, 30),
        "ownerMinutesPer30Days": ratio(row["ownerMinutes"], days, 30),
    }


def next_check(row):
    if any(row[k] is None for k in METRICS):
        return "欠測項目の取得・同一経路への帰属を確認。施策判定は保留。"
    if not row["views"]:
        return "閲覧の計測条件と掲載状態を確認。率の評価は保留。"
    if row["purchases"] and (row["contributionYen"] <= 0 or not row["ownerMinutes"]):
        return "案件別の直接費と総工数を再照合。受注拡大の判断は保留。"
    if not row["qualified"]:
        return "冒頭に対象用途を1つ明記すると、閲覧あたりの有効相談が増えるか。"
    if not row["quotes"]:
        return "見積に必要な素材を例示すると、相談から見積への移行が増えるか。"
    if not row["purchases"]:
        return "見積案に修正範囲の具体例を入れると、見積あたりの購入が増えるか。"
    return "相談時の要件整理を定型化すると、有効相談を維持して実質時間単価が上がるか。"


def analyze(data, today=None):
    require(type(data) is dict and set(data) == FIELDS)
    channel, product = data["channel"], data["product"]
    require(channel in ROUTES and re.fullmatch(r"P-[0-9]{3,6}", product))
    change, through = (date.fromisoformat(data[k]) for k in ("changeOn", "through"))
    today = today or datetime.now(timezone(timedelta(hours=9))).date()
    require(change - timedelta(days=1) <= through < today)
    end = change + timedelta(days=29)
    before = summarize(data["before"], change - timedelta(days=90), 90)
    after = None
    if data["after"] is not None:
        require(through >= end)
        after = summarize(data["after"], change, 30)
    delta = {}
    if after:
        for key, initial in before.items():
            if key.endswith("Pct") or "Per30Days" in key or key == "yenPerOwnerHour":
                final = after[key]
                delta[key.replace("Pct", "Pp")] = (
                    None if None in (initial, final) else final - initial)
    return {
        "channel": channel, "product": product, "route": ROUTES[channel],
        "through": through.isoformat(), "reviewAfter": end.isoformat(),
        "before": before, "after": after, "delta": delta or None,
        "nextCheck": next_check(after or before),
        "status": "記述比較のみ。小標本・欠測・同時施策では効果判定を保留。"
                  if after else "比較待ち。後期30日分は未集計。",
    }


def unique_keys(pairs):
    obj = dict(pairs)
    require(len(pairs) == len(obj))
    return obj


def main():
    try:
        result = analyze(json.load(sys.stdin, object_pairs_hook=unique_keys))
    except (ValueError, TypeError, OverflowError, RecursionError):
        print("入力エラー：匿名集計の項目・期間・数値・段階別件数を確認してください。", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
