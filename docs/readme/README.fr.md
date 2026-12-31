<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - assistant IA open source pour Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/fr/"><b>Site web</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Installer</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Documentation</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <b>Français</b> |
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

StrideAI est un coéquipier IA intégré à Azure DevOps. Posez vos questions en langage courant : il lit vos éléments de travail, sprints, code, pull requests, pipelines, plans de test et wiki, répond avec des tableaux et des graphiques, et fait le travail pour vous. Rien ne change tant que vous ne l'avez pas approuvé sur une carte.

Il fonctionne entièrement dans votre navigateur avec **vos propres modèles** : Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, toute API compatible OpenAI, ou un modèle sur votre propre machine. **Aucun serveur StrideAI**, aucun compte et aucune télémétrie.

![StrideAI](../../images/overview/banner.png)

## Ce qu'il fait

- **Stand-ups et santé du sprint en quelques secondes** : ce que chacun a terminé, ce qui est en cours, ce qui est bloqué et qui est surchargé.
- **De meilleurs éléments de travail avec moins de saisie** : découper les stories en tâches estimées, écrire les critères d'acceptation et les cas de test, réécrire avec les différences marquées.
- **Revues de pull requests** : constats par gravité avec fichier et ligne, vérifiés par rapport à l'élément de travail lié.
- **Pipelines et sécurité** : comprendre pourquoi une exécution a échoué, voir les vulnérabilités et les secrets exposés, et lancer revue, notes de version et contrôles de sécurité dans vos pipelines avec votre propre modèle.
- **Graphiques, chronologies et documents** : burnup, flux cumulé, prévisions, feuilles de route, diagrammes et wireframes.
- **La livraison visible** : sur chaque élément de travail, les pull requests, builds et environnements atteints par un changement, un parcours de livraison de Shaped à Done, ce qui a changé depuis votre dernière visite, et *Implement* qui ouvre une pull request brouillon après votre approbation.
- **Les tests sur l'élément de travail** : avancement et historique des tests, exécution des tests avec saisie des résultats, et un rapport de synthèse des tests en document Word pour les audits.
- **La santé de l'équipe sans devinettes de l'IA** : score de maturité d'une équipe, d'une zone ou d'un produit, et où sont vraiment passées les heures, en pages et en widgets de tableau de bord.
- **Aides pour le sprint et le tableau, sans IA** : objectifs de sprint, sommes rapides d’une sélection, modèles de tâches, listes de contrôle avec Definition of Ready et Done, éléments similaires, une page Étiquettes pour fusionner les étiquettes semblables et des cartes murales à imprimer.
- **Azure DevOps Services et Azure DevOps Server 2020 et versions ultérieures**, dans les 13 langues d'Azure DevOps.

## Démarrer

1. Installez StrideAI depuis le [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) dans votre organisation, ou chargez le `.vsix` sur Azure DevOps Server. Pour compiler et publier votre propre copie privée sous votre propre éditeur, suivez [Publish StrideAI privately](../self-publishing.md) (en anglais).
2. Un administrateur du projet ouvre **Paramètres du projet > StrideAI**, ajoute une connexion de modèle, sélectionne **Test models** puis **Save**.
3. Ouvrez **StrideAI > Chat** dans le menu du projet et demandez : _« Prépare le stand-up d'aujourd'hui »_.

La documentation pour les développeurs est en anglais : [README](../../README.md), [architecture](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Modèles pris en charge

Apportez votre propre modèle et votre propre clé ; StrideAI ne fournit ni l’un ni l’autre. Tout modèle avec appel d’outils (function calling) fonctionne :

| Fournisseur | Exemples de modèles | Où il s’exécute |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Votre abonnement Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Cloud d’OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Cloud d’Anthropic |
| API compatible OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | La passerelle ou le serveur de votre choix |
| Exécution locale | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Votre propre ordinateur |

Tous fonctionnent avec Azure DevOps Services et Azure DevOps Server. Points de terminaison, tâches de pipeline et stockage des clés : [models.md](../models.md) (en anglais).

## Licence

StrideAI est gratuit et open source sous [licence MIT](../../LICENSE).
