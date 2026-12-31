<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - open-source AI asistent pro Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/cs/"><b>Web</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Instalovat</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Dokumentace</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.pt.md">Português (Brasil)</a> |
  <a href="README.pl.md">Polski</a> |
  <b>Čeština</b> |
  <a href="README.tr.md">Türkçe</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI je AI kolega, který žije přímo v Azure DevOps. Ptejte se běžnou řečí: StrideAI čte vaše pracovní položky, sprinty, kód, žádosti o přijetí změn, kanály, testovací plány a wiki, odpovídá tabulkami a grafy a odvede práci za vás. Nic se nezmění, dokud to neschválíte na kartě.

StrideAI běží celé ve vašem prohlížeči s **vašimi vlastními modely**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, jakékoli rozhraní API kompatibilní s OpenAI nebo model na vašem vlastním počítači. Neexistuje **žádný server StrideAI**, žádný účet ani telemetrie.

![StrideAI](../../images/overview/banner.png)

## Co umí

- **Stand-upy a stav sprintu během několika sekund**: co kdo dokončil, co probíhá, co je blokované a kdo je nad kapacitou.
- **Lepší pracovní položky s menším psaním**: rozdělení příběhů na odhadnuté úkoly, psaní kritérií přijetí a testovacích případů, přepisy s vyznačenými rozdíly.
- **Revize žádostí o přijetí změn**: zjištění podle závažnosti se souborem a řádkem, ověřená vůči propojené pracovní položce.
- **Kanály a zabezpečení**: zjistěte, proč běh selhal, prohlédněte si otevřené chyby zabezpečení a odhalené tajné údaje a spouštějte revize, poznámky k verzi a kontroly zabezpečení jako úlohy kanálů s vlastním modelem.
- **Grafy, časové osy a dokumenty**: burnup, kumulativní tok, prognózy, plány, diagramy a drátěné modely.
- **Dodání na očích**: u každé pracovní položky pull requesty, buildy a prostředí, kam se změna dostala, cesta dodání od Shaped po Done, co se změnilo od vaší poslední návštěvy, a *Implement*, který po vašem schválení otevře koncept pull requestu.
- **Testování u pracovní položky**: průběh a historie testů, spouštění testů se záznamem výsledků a souhrnná zpráva o testech jako dokument Word pro audity.
- **Zdraví týmu bez hádání AI**: skóre zralosti týmu, oblasti nebo produktu a kam doopravdy šly hodiny, na stránkách i ve widgetech řídicího panelu.
- **Pomocníci pro sprint a tabuli bez AI**: cíle sprintu, rychlé součty výběru, šablony úkolů, kontrolní seznamy s Definition of Ready a Done, podobné položky, stránka Štítky ke sloučení podobných štítků a karty na nástěnku k tisku.
- **Azure DevOps Services a Azure DevOps Server 2020 a novější**, ve 13 jazycích, které nabízí Azure DevOps.

## Začínáme

1. Nainstalujte StrideAI z [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) do své organizace nebo nahrajte soubor `.vsix` na Azure DevOps Server. Chcete-li místo toho sestavit a publikovat vlastní soukromou kopii pod vlastním vydavatelem, postupujte podle [Publish StrideAI privately](../self-publishing.md) (anglicky).
2. Správce projektu otevře **Nastavení projektu > StrideAI**, přidá připojení modelu, vybere **Otestovat modely** a pak **Uložit**.
3. V nabídce projektu otevřete **StrideAI > Chat** a zeptejte se: _„Připrav dnešní stand-up“_.

Dokumentace pro vývojáře je v angličtině: [README](../../README.md), [Architektura](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Podporované modely

Přineste si vlastní model a vlastní klíč; StrideAI nedodává ani jedno. Funguje jakýkoli model s voláním nástrojů (function calling):

| Poskytovatel | Příklady modelů | Kde běží |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude ve Foundry | Vaše předplatné Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Cloud OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Cloud Anthropic |
| Rozhraní API kompatibilní s OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Brána nebo server podle vaší volby |
| Místní běhové prostředí | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Váš vlastní počítač |

Všechny fungují s Azure DevOps Services i Azure DevOps Server. Koncové body, úlohy kanálů a kde se ukládají klíče: [models.md](../models.md) (anglicky).

## Licence

StrideAI je zdarma a open source pod [licencí MIT](../../LICENSE).
