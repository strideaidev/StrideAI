<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - asistente de IA de código abierto para Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/es/"><b>Sitio web</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Instalar</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Documentación</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <b>Español</b> |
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

StrideAI es un compañero de equipo con IA dentro de Azure DevOps. Pregunta en lenguaje natural: lee tus elementos de trabajo, sprints, código, pull requests, pipelines, planes de prueba y wiki, responde con tablas y gráficos y hace el trabajo por ti. Nada cambia hasta que lo apruebas en una tarjeta.

Funciona por completo en tu navegador con **tus propios modelos**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, cualquier API compatible con OpenAI o un modelo en tu propio equipo. **Sin servidores de StrideAI**, sin cuenta y sin telemetría.

![StrideAI](../../images/overview/banner.png)

## Qué hace

- **Stand-ups y salud del sprint en segundos**: qué terminó cada persona, qué está en curso, qué está bloqueado y quién está sobrecargado.
- **Mejores elementos de trabajo escribiendo menos**: divide historias en tareas estimadas, escribe criterios de aceptación y casos de prueba, reescribe con las diferencias marcadas.
- **Revisiones de pull requests**: hallazgos por gravedad con archivo y línea, comprobados contra el elemento de trabajo vinculado.
- **Pipelines y seguridad**: descubre por qué falló una ejecución, ve vulnerabilidades y secretos expuestos, y ejecuta revisión, notas de versión y comprobaciones de seguridad en tus pipelines con tu propio modelo.
- **Gráficos, cronogramas y documentos**: burnup, flujo acumulado, previsiones, hojas de ruta, diagramas y wireframes.
- **La entrega a la vista**: en cada elemento de trabajo, las pull requests, compilaciones y entornos a los que llegó un cambio, un recorrido de entrega de Shaped a Done, qué cambió desde su última visita, e *Implement*, que abre una pull request en borrador tras su aprobación.
- **Pruebas en el elemento de trabajo**: progreso e historial de pruebas, ejecutar pruebas y registrar resultados, y un informe resumen de pruebas como documento Word para auditorías.
- **La salud del equipo sin conjeturas de IA**: puntuación de madurez de un equipo, un área o un producto, y adónde fueron realmente las horas, en páginas y widgets de panel.
- **Ayudas para sprints y paneles sin IA**: objetivos de sprint, sumas rápidas de una selección, plantillas de tareas, listas de comprobación con Definition of Ready y Done, elementos similares, una página Etiquetas para combinar etiquetas parecidas y tarjetas para la pared para imprimir.
- **Azure DevOps Services y Azure DevOps Server 2020 y posteriores**, en los 13 idiomas de Azure DevOps.

## Empezar

1. Instala StrideAI desde el [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) en tu organización, o sube el `.vsix` a Azure DevOps Server. Para compilar y publicar tu propia copia privada con tu propio publicador, sigue [Publish StrideAI privately](../self-publishing.md) (en inglés).
2. Un administrador del proyecto abre **Configuración del proyecto > StrideAI**, añade una conexión de modelo, selecciona **Test models** y luego **Save**.
3. Abre **StrideAI > Chat** en el menú del proyecto y pregunta: _«Prepara el stand-up de hoy»_.

La documentación para desarrolladores está en inglés: [README](../../README.md), [arquitectura](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Modelos compatibles

Traiga su propio modelo y su propia clave; StrideAI no incluye ninguno de los dos. Funciona cualquier modelo con llamadas a herramientas (function calling):

| Proveedor | Modelos de ejemplo | Dónde se ejecuta |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Su suscripción de Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Nube de OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Nube de Anthropic |
| API compatible con OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | La pasarela o el servidor que elija |
| Ejecución local | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Su propio equipo |

Todos funcionan con Azure DevOps Services y Azure DevOps Server. Endpoints, tareas de canalización y dónde se guardan las claves: [models.md](../models.md) (en inglés).

## Licencia

StrideAI es gratuito y de código abierto bajo la [licencia MIT](../../LICENSE).
