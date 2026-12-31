<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - 適用於 Azure DevOps 的開放原始碼 AI 助理</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/zh/"><b>網站</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>安裝</b></a> ·
  <a href="https://aistride.dev/docs/"><b>文件</b></a>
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
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <b>中文（繁體）</b>
</p>

StrideAI 是直接位於 Azure DevOps 中的 AI 隊友。用自然語言提問：StrideAI 會讀取您的工作項目、衝刺、程式碼、提取要求、管線、測試計劃與 Wiki，以表格與圖表回答，並為您完成工作。在您於卡片上核准之前，一切都不會變更。

StrideAI 完全在您的瀏覽器中執行，使用**您自己的模型**：Azure OpenAI、Microsoft Foundry、OpenAI、Anthropic Claude、任何 OpenAI 相容的 API，或您自己電腦上的模型。**沒有 StrideAI 伺服器**，沒有帳戶，也沒有遙測。

![StrideAI](../../images/overview/banner.png)

## 它能做什麼

- **幾秒內完成站立會議與衝刺健康情況**：每個人完成了什麼、哪些正在進行中、哪些受阻，以及誰超出容量。
- **以更少的打字產生更好的工作項目**：將劇本分解為已預估的工作、撰寫驗收準則與測試案例，並以標示差異的方式重寫。
- **提取要求檢閱**：依嚴重性排列的發現，附上檔案與行號，並對照連結的工作項目進行檢查。
- **管線與安全性**：找出執行失敗的原因、查看未解決的弱點與已外洩的祕密，並以您自己的模型在管線中執行檢閱、版本資訊與安全性工作。
- **圖表、時間軸與文件**：燃起圖、累積流程、預測、藍圖、圖表與線框圖。
- **看得見的交付**：每個工作項目上，變更到達的提取要求、組建與環境，從 Shaped 到 Done 的交付軌跡，自上次造訪後的變更，以及在您核准後開啟草稿提取要求的 *Implement*。
- **在工作項目上測試**：測試進度與歷程，執行測試並記錄結果，以及用於稽核的 Word 文件測試摘要報告。
- **不靠 AI 猜測的團隊健康度**：團隊、區域或產品的成熟度分數，以及實際工時花在哪裡，提供中樞頁面與儀表板小工具。
- **不用 AI 的衝刺與看板小幫手**：衝刺目標、選取項目的快速加總、工作範本、含 Definition of Ready 與 Done 的檢查清單、相似項目、合併相似標籤的「標籤」頁面，以及可列印的牆面卡片。
- **Azure DevOps Services 與 Azure DevOps Server 2020 及更新版本**，支援 Azure DevOps 提供的 13 種語言。

## 開始使用

1. 從 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) 將 StrideAI 安裝到您的組織，或將 `.vsix` 上傳到 Azure DevOps Server。若要改為以您自己的發行者建置並發佈私人複本，請依照 [Publish StrideAI privately](../self-publishing.md) (英文) 進行。
2. 專案管理員開啟 **專案設定 > StrideAI**，新增模型連線，選取 **Test models**，然後選取 **Save**。
3. 開啟專案功能表中的 **StrideAI > Chat**，然後提問：_「準備今天的站立會議」_。

開發人員文件以英文撰寫：[README](../../README.md)、[架構](../architecture.md)、[CONTRIBUTING](../../CONTRIBUTING.md)。

## 支援的模型

請自備模型與金鑰；StrideAI 兩者皆不提供。任何支援工具呼叫 (函式呼叫) 的模型都能使用：

| 提供者 | 範例模型 | 執行位置 |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | 您的 Azure 訂用帳戶 |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | OpenAI 的雲端 |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Anthropic 的雲端 |
| OpenAI 相容的 API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | 您選擇的閘道或伺服器 |
| 本機執行階段 | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | 您自己的電腦 |

全部都能在 Azure DevOps Services 與 Azure DevOps Server 上運作。端點、管線工作，以及金鑰的儲存位置：[models.md](../models.md) (英文)。

## 授權

StrideAI 免費且開放原始碼，採用 [MIT 授權](../../LICENSE)。
