<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - Assistente AI open source per Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/it/"><b>Sito web</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Installa</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Documentazione</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <b>Italiano</b> |
  <a href="README.pt.md">Português (Brasil)</a> |
  <a href="README.pl.md">Polski</a> |
  <a href="README.cs.md">Čeština</a> |
  <a href="README.tr.md">Türkçe</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI è un collega AI che lavora direttamente dentro Azure DevOps. Chiedi in linguaggio semplice: StrideAI legge elementi di lavoro, sprint, codice, richieste pull, pipeline, piani di test e wiki, risponde con tabelle e grafici e svolge il lavoro per te. Nulla cambia finché non lo approvi su una scheda.

StrideAI viene eseguito interamente nel tuo browser con **i tuoi modelli**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, qualsiasi API compatibile con OpenAI o un modello sul tuo computer. **Non esiste alcun server StrideAI**, nessun account e nessuna telemetria.

![StrideAI](../../images/overview/banner.png)

## Che cosa fa

- **Stand-up e stato dello sprint in pochi secondi**: che cosa ha completato ogni persona, che cosa è in corso, che cosa è bloccato e chi supera la propria capacità.
- **Elementi di lavoro migliori digitando meno**: scomponi le story in attività stimate, scrivi criteri di accettazione e test case, riscrivi con le differenze evidenziate.
- **Revisioni delle richieste pull**: risultati per gravità con file e riga, verificati rispetto all'elemento di lavoro collegato.
- **Pipeline e sicurezza**: scopri perché un'esecuzione non è riuscita, visualizza vulnerabilità aperte e segreti esposti, esegui nelle pipeline attività di revisione, note sulla versione e sicurezza con il tuo modello.
- **Grafici, sequenze temporali e documenti**: burnup, flusso cumulativo, previsioni, roadmap, diagrammi e wireframe.
- **La consegna in vista**: su ogni work item, le pull request, le build e gli ambienti raggiunti da una modifica, un percorso di consegna da Shaped a Done, cosa è cambiato dalla tua ultima visita, e *Implement*, che apre una pull request in bozza dopo la tua approvazione.
- **Test sul work item**: avanzamento e storico dei test, esecuzione dei test con registrazione dei risultati, e un report di sintesi dei test come documento Word per gli audit.
- **Salute del team senza congetture dell'IA**: punteggio di maturità di un team, un'area o un prodotto, e dove sono finite davvero le ore, in pagine e widget della dashboard.
- **Aiuti per sprint e bacheche senza IA**: obiettivi dello sprint, somme rapide di una selezione, modelli di attività, checklist con Definition of Ready e Done, elementi simili, una pagina Tag per unire i tag simili e schede da parete da stampare.
- **Azure DevOps Services e Azure DevOps Server 2020 e versioni successive**, nelle 13 lingue di Azure DevOps.

## Introduzione

1. Installa StrideAI nella tua organizzazione da [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) oppure carica il file `.vsix` in Azure DevOps Server. Per compilare e pubblicare invece una copia privata con il tuo editore, segui [Publish StrideAI privately](../self-publishing.md) (in inglese).
2. Un amministratore del progetto apre **Impostazioni progetto > StrideAI**, aggiunge una connessione a un modello, seleziona **Testa modelli** e poi **Salva**.
3. Apri **StrideAI > Chat** nel menu del progetto e chiedi: _"Prepara lo stand-up di oggi"_.

La documentazione per sviluppatori è in inglese: [README](../../README.md), [Architettura](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Modelli supportati

Usa il tuo modello e la tua chiave; StrideAI non fornisce né l'uno né l'altra. Funziona qualsiasi modello con chiamata di strumenti (function calling):

| Provider | Modelli di esempio | Dove viene eseguito |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | La tua sottoscrizione Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Il cloud di OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Il cloud di Anthropic |
| API compatibile con OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Il gateway o il server che scegli |
| Runtime locale | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Il tuo computer |

Tutti funzionano con Azure DevOps Services e Azure DevOps Server. Endpoint, attività di pipeline e dove vengono archiviate le chiavi: [models.md](../models.md) (in inglese).

## Licenza

StrideAI è gratuito e open source con [licenza MIT](../../LICENSE).
