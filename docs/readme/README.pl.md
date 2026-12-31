<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - asystent AI typu open source dla Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/pl/"><b>Witryna</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Instalacja</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Dokumentacja</b></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.pt.md">Português (Brasil)</a> |
  <b>Polski</b> |
  <a href="README.cs.md">Čeština</a> |
  <a href="README.tr.md">Türkçe</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI to członek zespołu AI działający bezpośrednio w Azure DevOps. Zadawaj pytania zwykłym językiem: StrideAI odczytuje Twoje elementy robocze, sprinty, kod, żądania ściągnięcia, potoki, plany testów i wiki, odpowiada za pomocą tabel i wykresów oraz wykonuje pracę za Ciebie. Nic się nie zmienia, dopóki nie zatwierdzisz tego na karcie.

StrideAI działa w całości w Twojej przeglądarce z **Twoimi własnymi modelami**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, dowolnym API zgodnym z OpenAI lub modelem na Twoim własnym komputerze. Nie ma **żadnego serwera StrideAI**, konta ani telemetrii.

![StrideAI](../../images/overview/banner.png)

## Co potrafi

- **Stand-upy i kondycja sprintu w kilka sekund**: co każda osoba ukończyła, co jest w toku, co jest zablokowane i kto przekracza swoją wydajność.
- **Lepsze elementy robocze przy mniejszej ilości pisania**: dzielenie historyjek na oszacowane zadania, pisanie kryteriów akceptacji i przypadków testowych, przeredagowania z zaznaczonymi różnicami.
- **Przeglądy żądań ściągnięcia**: ustalenia według ważności z plikiem i wierszem, sprawdzone względem powiązanego elementu roboczego.
- **Potoki i bezpieczeństwo**: sprawdzanie, dlaczego przebieg się nie powiódł, wgląd w otwarte luki w zabezpieczeniach i ujawnione wpisy tajne, zadania potoku do przeglądów, informacji o wersji i kontroli bezpieczeństwa z Twoim własnym modelem.
- **Wykresy, osie czasu i dokumenty**: burnup, skumulowany przepływ, prognozy, plany, diagramy i makiety.
- **Widoczne dostarczanie**: na każdym elemencie roboczym pull requesty, buildy i środowiska, do których dotarła zmiana, ścieżka dostarczenia od Shaped do Done, co się zmieniło od Twojej ostatniej wizyty, oraz *Implement*, który po Twojej akceptacji otwiera roboczy pull request.
- **Testy na elemencie roboczym**: postęp i historia testów, uruchamianie testów i zapis wyników oraz raport podsumowujący testy jako dokument Word do audytów.
- **Kondycja zespołu bez zgadywania przez AI**: ocena dojrzałości zespołu, obszaru lub produktu oraz to, na co naprawdę poszły godziny, na stronach i w widżetach pulpitu.
- **Pomoc przy sprintach i tablicach bez AI**: cele sprintu, szybkie sumy zaznaczenia, szablony zadań, listy kontrolne z Definition of Ready i Done, podobne elementy, strona Tagi do scalania podobnych tagów i karty na tablicę ścienną do wydruku.
- **Azure DevOps Services i Azure DevOps Server 2020 lub nowszy**, w 13 językach dostępnych w Azure DevOps.

## Pierwsze kroki

1. Zainstaluj StrideAI z [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) w swojej organizacji lub przekaż plik `.vsix` do Azure DevOps Server. Aby zamiast tego zbudować i opublikować własną prywatną kopię pod własnym wydawcą, postępuj zgodnie z instrukcjami w [Publish StrideAI privately](../self-publishing.md) (po angielsku).
2. Administrator projektu otwiera **Ustawienia projektu > StrideAI**, dodaje połączenie modelu, wybiera **Test models**, a następnie **Save**.
3. Otwórz **StrideAI > Chat** w menu projektu i zapytaj: _„Przygotuj dzisiejszy stand-up”_.

Dokumentacja dla deweloperów jest dostępna w języku angielskim: [README](../../README.md), [Architektura](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Obsługiwane modele

Użyj własnego modelu i własnego klucza; StrideAI nie dostarcza żadnego z nich. Działa każdy model obsługujący wywoływanie narzędzi (function calling):

| Dostawca | Przykładowe modele | Gdzie działa |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude w Foundry | Twoja subskrypcja Azure |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | Chmura OpenAI |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Chmura Anthropic |
| API zgodne z OpenAI | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Wybrana przez Ciebie brama lub serwer |
| Lokalne środowisko uruchomieniowe | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Twój własny komputer |

Wszystkie działają z Azure DevOps Services i Azure DevOps Server. Punkty końcowe, zadania potoku i miejsce przechowywania kluczy: [models.md](../models.md) (po angielsku).

## Licencja

StrideAI jest bezpłatny i dostępny jako open source na [licencji MIT](../../LICENSE).
