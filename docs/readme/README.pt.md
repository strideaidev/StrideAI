<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - assistente de IA de código aberto para o Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/pt/"><b>Site</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Instalar</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Documentação</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <b>Português (Brasil)</b> |
  <a href="README.pl.md">Polski</a> |
  <a href="README.cs.md">Čeština</a> |
  <a href="README.tr.md">Türkçe</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

O StrideAI é um colega de equipe de IA que fica dentro do Azure DevOps. Pergunte em linguagem natural: o StrideAI lê seus itens de trabalho, sprints, código, pull requests, pipelines, planos de teste e a wiki, responde com tabelas e gráficos e faz o trabalho por você. Nada muda até você aprovar em um cartão.

O StrideAI é executado inteiramente no seu navegador com **seus próprios modelos**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, qualquer API compatível com OpenAI ou um modelo na sua própria máquina. **Não há servidor do StrideAI**, nem conta, nem telemetria.

![StrideAI](../../images/overview/banner.png)

## O que ele faz

- **Dailies e saúde da sprint em segundos**: o que cada pessoa concluiu, o que está em andamento, o que está bloqueado e quem está acima da capacidade.
- **Itens de trabalho melhores com menos digitação**: divida histórias em tarefas estimadas, escreva critérios de aceitação e casos de teste e reescreva textos com as diferenças marcadas.
- **Revisões de pull requests**: problemas por gravidade, com arquivo e linha, verificados em relação ao item de trabalho vinculado.
- **Pipelines e segurança**: descubra por que uma execução falhou, veja vulnerabilidades em aberto e segredos expostos e execute tarefas de revisão, notas de versão e segurança nos pipelines com o seu próprio modelo.
- **Gráficos, linhas do tempo e documentos**: burnup, fluxo cumulativo, previsões, roteiros, diagramas e wireframes.
- **Entrega à vista**: em cada item de trabalho, os pull requests, builds e ambientes que uma mudança alcançou, uma trilha de entrega de Shaped a Done, o que mudou desde sua última visita, e *Implement*, que abre um pull request em rascunho após sua aprovação.
- **Testes no item de trabalho**: progresso e histórico de testes, executar testes e registrar resultados, e um relatório de resumo de testes como documento Word para auditorias.
- **Saúde da equipe sem palpites da IA**: pontuação de maturidade de uma equipe, área ou produto, e para onde as horas realmente foram, em páginas e widgets de painel.
- **Ajudas para sprint e quadro sem IA**: metas de sprint, somas rápidas de uma seleção, modelos de tarefas, checklists com Definition of Ready e Done, itens parecidos, uma página Tags para mesclar tags parecidas e cartões de parede para imprimir.
- **Azure DevOps Services e Azure DevOps Server 2020 e posteriores**, nos 13 idiomas do Azure DevOps.

## Introdução

1. Instale o StrideAI pelo [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) na sua organização ou carregue o `.vsix` no Azure DevOps Server. Para criar e publicar sua própria cópia privada com o seu próprio editor, siga [Publish StrideAI privately](../self-publishing.md) (em inglês).
2. Um administrador do projeto abre **Configurações do projeto > StrideAI**, adiciona uma conexão de modelo, seleciona **Test models** e depois **Save**.
3. Abra **StrideAI > Chat** no menu do projeto e pergunte: _"Prepare a daily de hoje"_.

A documentação para desenvolvedores está em inglês: [README](../../README.md), [Arquitetura](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Modelos compatíveis

Traga seu próprio modelo e sua própria chave; o StrideAI não fornece nenhum dos dois. Qualquer modelo com chamada de ferramentas (function calling) funciona:

| Provedor | Modelos de exemplo | Onde é executado |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Sua assinatura do Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Nuvem da OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Nuvem da Anthropic |
| API compatível com OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | O gateway ou servidor de sua escolha |
| Runtime local | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Seu próprio computador |

Todos funcionam com o Azure DevOps Services e o Azure DevOps Server. Pontos de extremidade, tarefas de pipeline e onde as chaves são armazenadas: [models.md](../models.md) (em inglês).

## Licença

O StrideAI é gratuito e de código aberto sob a [licença MIT](../../LICENSE).
