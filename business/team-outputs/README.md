# 新設事業チームの成果物と保存先

このPublicリポジトリには運用定義と空テンプレートを置く。Private情報はブランチを変えても安全にはならない。顧客の見積・契約・素材、営業先リスト・連絡先・返信、案件利益・原価・請求・口座・個人資産は保存しない。

## 専用Privateの初期化

[8領域の空ひな形](blueprint/README.md)を専用Privateへ配置する。リポジトリの所有者、ID、Private表示、権限、初期化時に競合がないことを確認し、下記の10ファイルだけを別ブランチに追加、変更一覧を照合してPR経由で反映する。既存ファイルの一括上書き、Publicの履歴の複製、他のPrivateへの代替保存は禁止。

```text
README.md, .gitignore
customers/template.md    相談と受注の区別
projects/template.md     合意・修正・検収・見積差分
production/template.md   素材・承認版・工程
sales/template.md        経路別の販売改善
knowledge/template.md    一般化した制作技術
decisions/template.md    意思決定と再評価
finance/template.md      採算・実働・入出金
reviews/template.md      社員評価・検証記録
```

保存前に閲覧者・保存対象・保持期間・案件間の分離を確認する。対応表やPrivate参照URLもPublicへ自動転記しない。Publicで必要な場合はオーナーが公開を認めた匿名IDと非機密の進捗だけにする。

Publicの `privateOutputRoot` は常に null とし、専用Privateの識別子・参照先は承認済みの非公開環境だけで管理する。実行の都度、保存先と許可範囲を照合できない場合は実データの永続保存を停止する。登録前の空様式と架空サンプルを実績やKPIに混ぜない。

## 共通フォーマット

[事業タスク様式](../../tasks/business-task-template.md)と各担当定義を使う。Publicへの保存が必要な匿名化資料は、匿名化の確認だけでなく公開承認を別途得る。既存の資産・編集部・Search Consoleの実行台帳に事業チームの実データを混ぜない。
