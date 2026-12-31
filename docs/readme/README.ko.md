<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - Azure DevOps용 오픈 소스 AI 어시스턴트</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/ko/"><b>웹사이트</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>설치</b></a> ·
  <a href="https://aistride.dev/docs/"><b>문서</b></a>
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
  <b>한국어</b> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI는 Azure DevOps 안에서 일하는 AI 팀원입니다. 평소 말하듯 물어보세요. StrideAI가 작업 항목, 스프린트, 코드, 끌어오기 요청, 파이프라인, 테스트 계획, 위키를 읽고, 표와 차트로 답하며, 작업을 대신 수행합니다. 카드에서 승인하기 전에는 아무것도 바뀌지 않습니다.

StrideAI는 **직접 선택한 모델**로 브라우저에서 완전히 실행됩니다. Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, 모든 OpenAI 호환 API, 또는 자신의 컴퓨터에 있는 모델을 사용할 수 있습니다. **StrideAI 서버가 없으며**, 계정도 원격 분석도 없습니다.

![StrideAI](../../images/overview/banner.png)

## 할 수 있는 일

- **몇 초 만에 스탠드업과 스프린트 상태 확인**: 각자 완료한 작업, 진행 중인 작업, 차단된 작업, 용량을 초과한 사람.
- **입력은 줄이고 더 나은 작업 항목**: 스토리를 추정된 작업으로 세분화하고, 수락 기준과 테스트 사례를 작성하며, 차이점을 표시하여 다시 씁니다.
- **끌어오기 요청 검토**: 연결된 작업 항목과 대조한, 파일과 줄이 포함된 심각도별 결과.
- **파이프라인 및 보안**: 실행이 실패한 이유를 찾고, 미해결 취약성과 노출된 비밀을 확인하며, 직접 선택한 모델로 검토, 릴리스 정보, 보안 검사를 파이프라인 작업으로 실행합니다.
- **차트, 타임라인, 문서**: 번업, 누적 흐름, 예측, 로드맵, 다이어그램, 와이어프레임.
- **한눈에 보이는 전달**: 모든 작업 항목에서 변경이 도달한 끌어오기 요청, 빌드, 환경, Shaped부터 Done까지의 전달 트랙, 마지막 방문 이후 바뀐 내용, 그리고 승인 후 초안 끌어오기 요청을 여는 *Implement*.
- **작업 항목에서 테스트**: 테스트 진행률과 기록, 테스트 실행과 결과 기록, 감사용 Word 문서 형태의 테스트 요약 보고서.
- **AI 추측 없는 팀 건강도**: 팀, 영역, 제품의 성숙도 점수와 실제 시간이 어디에 쓰였는지를 허브 페이지와 대시보드 위젯으로.
- **AI 없이 쓰는 스프린트와 보드 도우미**: 스프린트 목표, 선택 항목 빠른 합계, 작업 템플릿, Definition of Ready와 Done 체크리스트, 비슷한 항목, 비슷한 태그를 병합하는 태그 페이지, 인쇄용 벽 카드.
- **Azure DevOps Services 및 Azure DevOps Server 2020 이상**, Azure DevOps가 제공하는 13개 언어 지원.

## 시작하기

1. [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai)에서 조직에 StrideAI를 설치하거나, Azure DevOps Server에 `.vsix`를 업로드하세요. 대신 자체 게시자로 비공개 사본을 빌드하고 게시하려면 [Publish StrideAI privately](../self-publishing.md)(영어)를 따르세요.
2. 프로젝트 관리자가 **프로젝트 설정 > StrideAI**를 열고 모델 연결을 추가한 다음 **모델 테스트**, 그다음 **저장**을 선택합니다.
3. 프로젝트 메뉴에서 **StrideAI > Chat**을 열고 다음과 같이 질문하세요: _"오늘의 스탠드업을 준비해 줘"_.

개발자 문서는 영어로 제공됩니다: [README](../../README.md), [아키텍처](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## 지원되는 모델

자체 모델과 키를 사용하세요. StrideAI는 둘 다 제공하지 않습니다. 도구 호출(함수 호출)을 지원하는 모든 모델이 작동합니다:

| 공급자 | 모델 예시 | 실행 위치 |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | 사용자의 Azure 구독 |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | OpenAI 클라우드 |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Anthropic 클라우드 |
| OpenAI 호환 API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | 선택한 게이트웨이 또는 서버 |
| 로컬 런타임 | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | 자신의 컴퓨터 |

모두 Azure DevOps Services 및 Azure DevOps Server에서 작동합니다. 엔드포인트, 파이프라인 작업, 키 저장 위치: [models.md](../models.md)(영어).

## 라이선스

StrideAI는 [MIT 라이선스](../../LICENSE)에 따른 무료 오픈 소스입니다.
