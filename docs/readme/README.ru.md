<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI — ИИ-ассистент с открытым исходным кодом для Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/ru/"><b>Веб-сайт</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Установить</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Документация</b></a>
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
  <b>Русский</b> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI — это ИИ-напарник прямо в Azure DevOps. Спрашивайте простым языком: StrideAI читает ваши рабочие элементы, спринты, код, запросы на вытягивание, конвейеры, планы тестирования и вики, отвечает таблицами и диаграммами и выполняет работу за вас. Ничего не меняется, пока вы не утвердите изменение на карточке.

StrideAI работает полностью в вашем браузере с **вашими собственными моделями**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, любым API, совместимым с OpenAI, или моделью на вашем собственном компьютере. **Сервера StrideAI нет**, как нет ни учетной записи, ни телеметрии.

![StrideAI](../../images/overview/banner.png)

## Что он умеет

- **Стендапы и состояние спринта за секунды**: что каждый завершил, что в работе, что заблокировано и кто перегружен.
- **Более качественные рабочие элементы при меньшем наборе текста**: разбиение историй на оцененные задачи, написание критериев приемки и тестовых случаев, новые редакции с выделенными различиями.
- **Проверка запросов на вытягивание**: замечания по серьезности с указанием файла и строки, сверенные со связанным рабочим элементом.
- **Конвейеры и безопасность**: выясняйте, почему запуск завершился сбоем, смотрите открытые уязвимости и раскрытые секреты, запускайте в конвейерах задачи проверки кода, заметок о выпуске и безопасности с вашей собственной моделью.
- **Диаграммы, временные шкалы и документы**: диаграммы выполнения, накопительный поток, прогнозы, дорожные карты, схемы и каркасы.
- **Поставка на виду**: в каждом рабочем элементе — пул-реквесты, сборки и среды, до которых дошло изменение, путь поставки от Shaped до Done, что изменилось с вашего последнего визита, и *Implement*, который после вашего одобрения открывает черновой пул-реквест.
- **Тестирование в рабочем элементе**: прогресс и история тестов, запуск тестов с записью результатов и итоговый отчёт о тестировании в виде документа Word для аудита.
- **Здоровье команды без догадок ИИ**: оценка зрелости команды, области или продукта и то, куда на самом деле ушли часы, на страницах и в виджетах панелей мониторинга.
- **Помощники для спринта и доски без ИИ**: цели спринта, быстрые суммы по выделению, шаблоны задач, чек-листы с Definition of Ready и Done, похожие элементы, страница «Теги» для объединения похожих тегов и карточки для настенной доски для печати.
- **Azure DevOps Services и Azure DevOps Server 2020 и более поздних версий**, на 13 языках Azure DevOps.

## Начало работы

1. Установите StrideAI из [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) в своей организации или загрузите файл `.vsix` в Azure DevOps Server. Чтобы вместо этого собрать и опубликовать собственную закрытую копию под своим издателем, следуйте инструкции [Publish StrideAI privately](../self-publishing.md) (на английском языке).
2. Администратор проекта открывает **Параметры проекта > StrideAI**, добавляет подключение к модели, нажимает **Test models**, а затем **Save**.
3. Откройте **StrideAI > Chat** в меню проекта и спросите: _«Подготовь сегодняшний стендап»_.

Документация для разработчиков доступна на английском языке: [README](../../README.md), [архитектура](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Поддерживаемые модели

Используйте собственную модель и собственный ключ; StrideAI не предоставляет ни того ни другого. Подойдет любая модель с поддержкой вызова инструментов (function calling):

| Поставщик | Примеры моделей | Где работает |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude в Foundry | Ваша подписка Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Облако OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Облако Anthropic |
| API, совместимый с OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Шлюз или сервер по вашему выбору |
| Локальная среда выполнения | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Ваш собственный компьютер |

Все они работают с Azure DevOps Services и Azure DevOps Server. Конечные точки, задачи конвейера и где хранятся ключи: [models.md](../models.md) (на английском языке).

## Лицензия

StrideAI распространяется бесплатно и с открытым исходным кодом по [лицензии MIT](../../LICENSE).
