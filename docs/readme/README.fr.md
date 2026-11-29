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
  <a href="README.tr.md">Türkçe</a>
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
- **Azure DevOps Services et Azure DevOps Server 2020 et versions ultérieures**, en anglais, allemand, français, espagnol et turc.

## Démarrer

1. Installez StrideAI depuis le [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) dans votre organisation, ou chargez le `.vsix` sur Azure DevOps Server. Pour compiler et publier votre propre copie privée sous votre propre éditeur, suivez [Publish StrideAI privately](../self-publishing.md) (en anglais).
2. Un administrateur du projet ouvre **Paramètres du projet > StrideAI**, ajoute une connexion de modèle, sélectionne **Test models** puis **Save**.
3. Ouvrez **StrideAI > Chat** dans le menu du projet et demandez : _« Prépare le stand-up d'aujourd'hui »_.

La documentation pour les développeurs est en anglais : [README](../../README.md), [architecture](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Licence

StrideAI est gratuit et open source sous [licence MIT](../../LICENSE).
