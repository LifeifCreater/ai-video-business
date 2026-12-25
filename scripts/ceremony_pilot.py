"""PILOT-CEREMONY-01: fictional choices and text previews only. No I/O except stdio."""
import argparse
import json
import sys


EVENTS = {
    "wedding": ("entrance", "guests", "二人の出会い", "扉が開く", "披露宴の入場"),
    "graduation": ("farewell", "classmates", "教室の思い出", "窓から空へ", "それぞれの未来"),
}
CHOICES = {
    "to": {"guests": "参列者", "classmates": "同級生", "family": "家族"},
    "message": {"thanks": "感謝", "hope": "希望"},
    "material": {"photos": "架空写真", "drawings": "架空イラスト"},
    "avoid": {"flash": "点滅なし", "zoom": "急な拡大なし"},
    "aspect": {"16:9": "横長", "9:16": "縦長"},
}
FIXES = {"face_mismatch": "restore_face", "missing_mark": "add_mark",
         "image_changed": "replace_image", "continuity": "match_light"}


def require(condition):
    if not condition:
        raise ValueError("invalid choice")


def positive(n):
    return type(n) is int and 1 <= n <= 999


def story_key(brief):
    require(type(brief) is dict and set(brief) == set(CHOICES) | {"event", "scene", "seconds", "version"})
    scene, audience, *_ = EVENTS[brief["event"]]
    require(brief["scene"] == scene and brief["to"] in (audience, "family"))
    require(positive(brief["version"]) and positive(brief["seconds"]) and brief["seconds"] in (30, 60, 90))
    require(all(brief[k] in choices for k, choices in CHOICES.items()))
    # Approval references bind every choice, not just a user-supplied version number.
    return ".".join(str(brief[k]) for k in sorted(brief))


def example(event):
    scene, audience, *_ = EVENTS[event]
    brief = dict(event=event, scene=scene, to=audience, message="thanks" if event == "wedding" else "hope",
                 seconds=60, aspect="16:9", material="photos", avoid="flash", version=1)
    story = story_key(brief)
    shots = []
    for number in (1, 2):
        image = f"{story}.C{number}.I1"
        trial = dict(id=number, source=image, watermark=True, quality="mock_ok", reason=None, change=None)
        shots.append(dict(imageVersion=1, imageApproval=image, adopt=f"{image}.T{number}", attempts=[trial]))
    return dict(fictional=True, rights="mock_ok", maxAttempts=4, brief=brief,
                storyApproval=story, shots=shots)


def simulate(data):
    require(type(data) is dict and set(data) == {
        "fictional", "rights", "maxAttempts", "brief", "storyApproval", "shots"})
    require(data["fictional"] is True)
    result = {"status": "hold", "label": "架空の文章案のみ。実生成・画質検証・販売なし。"}
    brief, shots = data["brief"], data["shots"]
    story = story_key(brief)
    require(type(shots) is list and len(shots) == 2)
    seen = set()
    for shot in shots:
        require(type(shot) is dict and set(shot) == {"imageVersion", "imageApproval", "adopt", "attempts"})
        require(positive(shot["imageVersion"]) and type(shot["attempts"]) is list)
        for i, trial in enumerate(shot["attempts"]):
            require(type(trial) is dict and set(trial) == {
                "id", "source", "watermark", "quality", "reason", "change"})
            require(positive(trial["id"]) and trial["id"] not in seen)
            seen.add(trial["id"])
            require(trial["quality"] in ("mock_ok", "face_mismatch", "continuity", None))
            require(trial["watermark"] is None or type(trial["watermark"]) is bool)
            if i:
                require(trial["reason"] in FIXES and trial["change"] == FIXES[trial["reason"]])
            else:
                require(trial["reason"] is None and trial["change"] is None)
    if data["rights"] != "mock_ok" or not positive(data["maxAttempts"]) or len(seen) > data["maxAttempts"]:
        return dict(result, reason="仮の許諾または総試行上限を確認")

    _, _, opening, transition, ending = EVENTS[brief["event"]]
    options = {k: choices[brief[k]] for k, choices in CHOICES.items()}
    result.update(storyVersion=story, storyboard=[f"導入：{opening}", f"転換：{transition}",
                  f"結び：{ending}。{options['to']}へ{options['message']}を届ける"],
                  checks="架空の丸顔・黒い短髪・白い襟・左からの柔光。冒頭／中間／末尾と隣接カットで比較。",
                  shots=[])
    for number, (shot, focus) in enumerate(zip(shots, (opening, transition)), 1):
        image = f"{story}.C{number}.I{shot['imageVersion']}"
        cut = {"imageRef": image, "keyVisual": f"{options['material']}で{focus}。"
               f"{options['aspect']}、{options['avoid']}。", "state": "review_story"}
        result["shots"].append(cut)
        if data["storyApproval"] != story:
            continue
        if shot["imageApproval"] != image:
            cut["state"] = "review_image"
            continue
        cut["state"] = "review_trial"
        cut["candidates"] = []
        for trial in shot["attempts"]:
            if trial["source"] != image or trial["watermark"] is not True or trial["quality"] != "mock_ok":
                continue
            ref = f"{image}.T{trial['id']}"
            text = f"【確認用】「{focus}」の場面で、{options['to']}に{options['message']}を伝える。"
            cut["candidates"].append({"ref": ref, "text": text})
            if shot["adopt"] == ref:
                cut.update(state="mock_selected", adopted=ref)
    if all(c["state"] == "mock_selected" for c in result["shots"]):
        result.update(status="quote_draft", handoff={
            "to": "proposal_estimation", "selected": [c["adopted"] for c in result["shots"]],
            "remaining": f"全体{brief['seconds']}秒。場面のつなぎと結び「{ending}」を設計",
            "revisions": "承認版の表記調整と構成変更・再生成を分けて積算",
            "ownerMinutes": None, "estimateTasks": ["素材照合", "残りの生成と編集", "品質確認", "修正と書き出し"],
            "unresolved": ["実素材の許諾", "実映像の品質", "音源", "必要工数と費用", "納期"],
        })
    return result


def unique_keys(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs))
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    for option in ("--demo", "--example"):
        mode.add_argument(option, nargs="?", const="wedding", choices=EVENTS)
    args = parser.parse_args()
    try:
        event = args.demo or args.example
        data = example(event) if event else json.load(sys.stdin, object_pairs_hook=unique_keys)
        print(json.dumps(data if args.example else simulate(data), ensure_ascii=False, indent=2))
    except (KeyError, ValueError, TypeError, RecursionError):
        print("入力エラー：架空の選択肢、試行ID、再試行理由と変更点を確認。", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
