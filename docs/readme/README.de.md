<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - Open-Source-KI-Assistent für Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/de/"><b>Website</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Installieren</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Doku</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <b>Deutsch</b> |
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
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI ist ein KI-Teammitglied direkt in Azure DevOps. Fragen Sie in normaler Sprache: StrideAI liest Ihre Work Items, Sprints, Code, Pull Requests, Pipelines, Testpläne und das Wiki, antwortet mit Tabellen und Diagrammen und erledigt die Arbeit für Sie. Nichts ändert sich, bevor Sie es auf einer Karte genehmigen.

StrideAI läuft vollständig in Ihrem Browser mit **Ihren eigenen Modellen**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, jede OpenAI-kompatible API oder ein Modell auf Ihrem eigenen Rechner. Es gibt **keinen StrideAI-Server**, kein Konto und keine Telemetrie.

![StrideAI](../../images/overview/banner.png)

## Was es kann

- **Stand-ups und Sprint-Zustand in Sekunden**: was jede Person erledigt hat, was in Arbeit ist, was blockiert ist und wer überlastet ist.
- **Bessere Work Items mit weniger Tippen**: Stories in geschätzte Tasks zerlegen, Akzeptanzkriterien und Testfälle schreiben, Umformulierungen mit markierten Unterschieden.
- **Pull-Request-Reviews**: Befunde nach Schweregrad mit Datei und Zeile, geprüft gegen das verknüpfte Work Item.
- **Pipelines und Sicherheit**: herausfinden, warum ein Lauf fehlschlug, offene Schwachstellen und offengelegte Secrets sehen, Review-, Release-Notes- und Sicherheits-Tasks in Pipelines mit Ihrem eigenen Modell.
- **Diagramme, Zeitpläne und Dokumente**: Burnup, Cumulative Flow, Prognosen, Roadmaps, Diagramme und Wireframes.
- **Lieferung sichtbar**: auf jedem Work Item die Pull Requests, Builds und Umgebungen, die eine Änderung erreicht hat, ein Lieferweg von Shaped bis Done, was sich seit Ihrem letzten Besuch geändert hat, und *Implement*, das nach Ihrer Freigabe einen Draft-Pull-Request öffnet.
- **Testen am Work Item**: Testfortschritt und -verlauf, Tests ausführen und Ergebnisse erfassen sowie ein Testabschlussbericht als Word-Dokument für Audits.
- **Teamzustand ohne KI-Schätzungen**: Reifegrad für ein Team, einen Bereich oder ein Produkt und wohin die echten Stunden gingen, als Hub-Seiten und Dashboard-Widgets.
- **Sprint- und Board-Helfer ohne KI**: Sprintziele, Schnellsummen einer Auswahl, Aufgabenvorlagen, Checklisten mit Definition of Ready und Done, ähnliche Elemente, eine Seite Tags zum Zusammenführen ähnlicher Tags und Karten für die Wand zum Drucken.
- **Azure DevOps Services und Azure DevOps Server 2020 und neuer**, in den 13 Sprachen von Azure DevOps.

## Loslegen

1. StrideAI aus dem [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) in Ihrer Organisation installieren oder die `.vsix` auf Azure DevOps Server hochladen. Um stattdessen eine eigene private Kopie unter Ihrem eigenen Publisher zu bauen und zu veröffentlichen, folgen Sie [Publish StrideAI privately](../self-publishing.md) (Englisch).
2. Ein Projektadministrator öffnet **Projekteinstellungen > StrideAI**, fügt eine Modellverbindung hinzu, wählt **Test models** und dann **Save**.
3. **StrideAI > Chat** im Projektmenü öffnen und fragen: _„Bereite das heutige Stand-up vor“_.

Die Entwicklerdokumentation ist auf Englisch: [README](../../README.md), [Architektur](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Unterstützte Modelle

Bringen Sie Ihr eigenes Modell und Ihren eigenen Schlüssel mit; StrideAI liefert keines von beiden. Jedes Modell mit Tool-Aufrufen (Function Calling) funktioniert:

| Anbieter | Beispielmodelle | Wo es läuft |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Ihr Azure-Abonnement |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Cloud von OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Cloud von Anthropic |
| OpenAI-kompatible API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Das Gateway oder der Server Ihrer Wahl |
| Lokale Laufzeit | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Ihr eigener Computer |

Alle funktionieren mit Azure DevOps Services und Azure DevOps Server. Endpunkte, Pipeline-Tasks und wo Schlüssel gespeichert werden: [models.md](../models.md) (Englisch).

## Lizenz

StrideAI ist kostenlos und Open Source unter der [MIT-Lizenz](../../LICENSE).
