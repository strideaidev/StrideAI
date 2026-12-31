<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - Azure DevOps 向けのオープン ソース AI アシスタント</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/ja/"><b>Web サイト</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>インストール</b></a> ·
  <a href="https://aistride.dev/docs/"><b>ドキュメント</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.pt.md">Português (Brasil)</a> |
  <a href="README.pl.md">Polski</a> |
  <a href="README.cs.md">Čeština</a> |
  <a href="README.tr.md">Türkçe</a> |
  <a href="README.ru.md">Русский</a> |
  <b>日本語</b> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI は、Azure DevOps の中で働く AI チームメイトです。普段の言葉で質問すると、StrideAI が作業項目、スプリント、コード、プル リクエスト、パイプライン、テスト計画、Wiki を読み取り、表やグラフで回答し、作業を代わりに行います。カード上であなたが承認するまで、何も変更されません。

StrideAI は **独自のモデル** を使って完全にブラウザー内で動作します: Azure OpenAI、Microsoft Foundry、OpenAI、Anthropic Claude、任意の OpenAI 互換 API、または自分のマシン上のモデル。**StrideAI のサーバーはなく**、アカウントもテレメトリもありません。

![StrideAI](../../images/overview/banner.png)

## できること

- **スタンドアップとスプリントの健全性を数秒で**: 各メンバーが完了したこと、進行中のこと、ブロックされていること、キャパシティを超過している人。
- **少ない入力でより良い作業項目を**: ストーリーを見積もり付きのタスクに分割し、受け入れ基準とテスト ケースを作成し、違いを明示して書き直します。
- **プル リクエストのレビュー**: 重大度別の指摘事項をファイルと行番号付きで示し、リンクされた作業項目と照合します。
- **パイプラインとセキュリティ**: 実行が失敗した理由を特定し、未解決の脆弱性と漏洩したシークレットを確認できます。レビュー、リリース ノート、セキュリティのタスクを、独自のモデルでパイプライン内で実行できます。
- **グラフ、タイムライン、ドキュメント**: バーンアップ、累積フロー、予測、ロードマップ、図、ワイヤーフレーム。
- **デリバリーが見える**: 各作業項目で、変更が届いたプル リクエスト、ビルド、環境、Shaped から Done までのデリバリー トラック、前回の訪問以降の変更、そして承認後にドラフトのプル リクエストを開く *Implement*。
- **作業項目でのテスト**: テストの進捗と履歴、テストの実行と結果の記録、監査用の Word 文書としてのテスト サマリー レポート。
- **AI の推測なしのチームの健全性**: チーム、エリア、製品の成熟度スコアと、実際の時間がどこに使われたかを、ハブ ページとダッシュボード ウィジェットで。
- **AI を使わないスプリントとボードの補助**: スプリント目標、選択項目のクイック合計、タスク テンプレート、Definition of Ready と Done のチェックリスト、類似項目、似たタグを統合するタグ ページ、印刷できる壁用カード。
- **Azure DevOps Services と Azure DevOps Server 2020 以降**に対応し、Azure DevOps の 13 言語で利用できます。

## はじめに

1. [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) から組織に StrideAI をインストールするか、Azure DevOps Server に `.vsix` をアップロードします。代わりに独自の発行元で非公開のコピーをビルドして公開する場合は、[Publish StrideAI privately](../self-publishing.md) (英語) の手順に従ってください。
2. プロジェクト管理者が **[プロジェクトの設定] > [StrideAI]** を開き、モデル接続を追加して、**[モデルのテスト]**、続いて **[保存]** を選択します。
3. プロジェクト メニューで **StrideAI > Chat** を開き、_「今日のスタンドアップを準備して」_ と質問します。

開発者向けドキュメントは英語で提供されています: [README](../../README.md)、[アーキテクチャ](../architecture.md)、[CONTRIBUTING](../../CONTRIBUTING.md)。

## 対応モデル

モデルとキーはご自身でご用意ください。StrideAI にはどちらも含まれていません。ツール呼び出し (関数呼び出し) に対応したモデルであれば動作します:

| プロバイダー | モデルの例 | 実行場所 |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | 自社の Azure サブスクリプション |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | OpenAI のクラウド |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Anthropic のクラウド |
| OpenAI 互換 API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | 選択したゲートウェイまたはサーバー |
| ローカル ランタイム | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | 自分のコンピューター |

いずれも Azure DevOps Services と Azure DevOps Server で動作します。エンドポイント、パイプライン タスク、キーの保存場所: [models.md](../models.md) (英語)。

## ライセンス

StrideAI は [MIT ライセンス](../../LICENSE) のもとで提供される、無料のオープン ソース ソフトウェアです。
