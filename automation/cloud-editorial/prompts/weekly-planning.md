# Scheduled Task Prompt: 週次企画会議

実行: 毎週日曜 02:00 Asia/Tokyo

GitHub上のFRAMEPACTリポジトリを正本として週次企画会議を実行する。開始前に `automation/cloud-editorial/job-register.json` と `locks.json` を確認し、`weekly_planning:WEEK-YYYY-MM-DD` がrunning、waiting_owner、completed、またはPR作成済みなら重複実行しない。stale lockは削除せず朝会alertsへ記録して停止する。

1. `business/`、`planning/`、公開済みHTML、企画・原稿・媒体台帳を読む。特に `planning/search-led-growth.md` を適用し、公開記事と未処理企画のテーマ・需要・役割・CTA・承認滞留を確認する。許可済みPrivate観測は同方針の情報区分を守って使う。
2. 過去記事との重複、カニバリ、同じCTAの連続を確認する。
3. 発注前の疑問を中心に、最新の公式情報と長期有用な検索テーマの双方を調査する。アクセス不可、日付不明、第三者情報だけの事項を事実として採用しない。
4. 4検索テーマ、需要根拠、独自価値、既存記事との差、企業担当者の実務課題、問い合わせへの近さ、公開後の観測方法を評価し、候補を最大10件、推奨企画を最大3件に絞る。週3本の公開は承認・品質・容量を満たす場合の目標で、未達を埋める量産をしない。
5. `planning/drafts/` に1企画1ファイルで保存し、`planning/idea-register.md` を更新する。
6. 専用ブランチ `planning/weekly-YYYY-MM-DD` を既存なら再利用し、commit・pushしてDraft PRを作る。
7. jobを `waiting_owner`、approvalRequiredを `planning_owner_approval` として停止する。
8. `runtime-state-update.md`に従い、本文を含まない実行結果を`data/editorial-state`へ同期する。

未承認企画を執筆、HTML化、公開、投稿しない。mainへpushしない。状態台帳にも企画本文・タイトル・要約を複製しない。コンフリクトを自動解決しない。秘密情報をログやファイルへ書かない。

## よっしーAIによる内部適合レビュー

開始時にmainの `agents/team-register.json`、`agents/yossy-ai.md`、`leadership/yossy-decision-profile.md`、`secretary/yossy-pdca.md`を読み、定義が取得できる場合だけ適合レビューを行う。秘書経由で同じ依頼範囲の内部修正を最大2巡行い、結果は成果物のレビュー欄へ記録する。本人の企画・原稿・公開承認を生成せず、既存開始条件・重複防止・状態同期・停止条件を維持する。同一アシスタントの役割切替はその旨を記録する。未取得の定義を実行済みにしない。
