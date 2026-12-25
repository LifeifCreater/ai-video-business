# 採用カットの編集準備（Mac / Linux）

[制作エンジニア](production-automation-engineer.md)用の[ローカルツール](../scripts/prepare_edit.py)。Premiere Proで人が読み込む動画を集め、照合表を作る。編集・変換・バックアップの自動運転や納品を行わない。

## 入力

私有のローカル領域だけを使用し、このリポジトリ・Git作業ツリー・同期フォルダ・共有ストレージの外に置く。素材、入力JSON、照合表、ログをPublicやCIに置かない。以下は架空例で、動画の代わりに3バイトのテストデータを想定したもの。

```json
{
  "source": "/Volumes/Example/inputs",
  "output": "/Volumes/Example/edit-01",
  "backup": "/Volumes/ExampleBackup/copy-01",
  "manifest": {
    "schemaVersion": 1, "project": 1, "budgetCredits": 10, "otherCredits": 0, "maxAttempts": 2,
    "cuts": [{
      "id": 1, "image": [1, 1],
      "approved": {"image": [1, 1], "verified": true, "evidenceId": 101},
      "rights": {"image": [1, 1], "verified": true, "evidenceId": 201},
      "attempts": [{"run": 1, "image": [1, 1], "status": "accepted", "credits": 2}],
      "retry": false, "nextCredits": null
    }]
  },
  "files": {
    "P1/C1/I1-v1-r1": {"file": "dummy.mov", "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
  }
}
```

- `manifest` は[制作事前検査](../scripts/production_pilot.py)の入力そのもの。判定結果を流用せず再計算する。採用と権利・開始画像承認の根拠をPMと照合し、編集・複製の許諾と対象範囲を別途確認する。
- `files` は全編集候補の `outputKey` に対してのみ、素材ルート内の相対動画名と採用確認時点のSHA-256（小文字64桁）を指定。採用版と実ファイルの対応を人が確認してからハッシュを記録する。形式は mov/mp4/m4v/mxf。拡張子や照合一致は、映像内容・画質・互換性の保証ではない。
- パスは正規化済み絶対パス。素材ルートと出力先は分離し、シンボリックリンクや `..` を使わない。出力先の親だけを用意し、同時に他の処理から変更しない。任意の `backup` は別媒体にする。別媒体・非同期領域かどうかはツールでは判別しない。

## 手順

1. リポジトリ直下から `python3 -B scripts/prepare_edit.py < /Volumes/Example/job.json`。既定は読取検査のみ。採用版のキーと除外数を確認する。候補なし・対応不一致・既存出力先・入力不正は停止する。
2. その案件の複製先と実行の許可がある場合だけ `python3 -B scripts/prepare_edit.py --copy < /Volumes/Example/job.json`。新規の専用フォルダに入力順で連番を付けてコピーし、コピー前・中・後でハッシュを照合する。コピー先ごとに `media/` と確認用 `edit-list.csv` ができる。出力先の絶対パスや元ファイル名は照合表に入れない。
3. 終了コード0で `dryRun: false` と `verifiedCopies`（複製先数）を確認後、`media/` の採用素材をPremiere Proへ手動で取り込み、照合表と画・音を確認する。CSVは照合用でありプロジェクトファイルではない。終了コード2や中断時は部分コピーを使用せず、内容を非公開で確認し、新しい出力先で再検査する。既存ファイルの上書き・移動・削除は行わない。
