<br />
<p align="center">
  <img src="../../images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - Azure DevOps için açık kaynak yapay zekâ asistanı</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev/tr/"><b>Web sitesi</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Yükle</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Dokümanlar</b></a>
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
  <b>Türkçe</b> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.zh.md">中文（繁體）</a>
</p>

StrideAI, Azure DevOps içinde çalışan bir yapay zekâ takım arkadaşıdır. Günlük dille sorun: iş öğelerinizi, sprintlerinizi, kodunuzu, pull request'lerinizi, pipeline'larınızı, test planlarınızı ve wiki'nizi okur, tablolar ve grafiklerle yanıt verir ve işi sizin yerinize yapar. Siz bir kartta onaylamadan hiçbir şey değişmez.

Tamamen tarayıcınızda, **kendi modellerinizle** çalışır: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, OpenAI uyumlu herhangi bir API veya kendi bilgisayarınızdaki bir model. **StrideAI sunucusu yok**, hesap yok, telemetri yok.

![StrideAI](../../images/overview/banner.png)

## Neler yapar

- **Saniyeler içinde stand-up ve sprint durumu**: herkesin neyi bitirdiği, neyin sürdüğü, neyin engellendiği ve kimin kapasitesini aştığı.
- **Daha az yazarak daha iyi iş öğeleri**: hikâyeleri tahminli görevlere bölün, kabul kriterleri ve test senaryoları yazın, farkları işaretlenmiş şekilde yeniden yazın.
- **Pull request incelemeleri**: dosya ve satırıyla, önem derecesine göre bulgular; bağlı iş öğesine göre kontrol edilir.
- **Pipeline'lar ve güvenlik**: bir çalıştırmanın neden başarısız olduğunu bulun, açık zafiyetleri ve açığa çıkmış gizli bilgileri görün; inceleme, sürüm notu ve güvenlik kontrollerini kendi modelinizle pipeline'larda çalıştırın.
- **Grafikler, zaman çizelgeleri ve belgeler**: burnup, kümülatif akış, tahminler, yol haritaları, diyagramlar ve wireframe'ler.
- **Teslimatı görün**: her iş öğesinde bir değişikliğin ulaştığı pull request'ler, derlemeler ve ortamlar, Shaped'den Done'a teslimat yolu, son ziyaretinizden beri neyin değiştiği ve onayınızdan sonra taslak pull request açan *Implement*.
- **İş öğesinde test**: test ilerlemesi ve geçmişi, testleri çalıştırıp sonuçları kaydetme ve denetimler için Word belgesi olarak test özet raporu.
- **Yapay zekâ tahmini olmadan takım sağlığı**: bir takım, alan ya da ürün için olgunluk puanı ve gerçek saatlerin nereye gittiği; hub sayfalarında ve pano widget'larında.
- **Yapay zekâsız sprint ve pano yardımcıları**: sprint hedefleri, seçim için hızlı toplamlar, görev şablonları, Definition of Ready ve Done ile kontrol listeleri, benzer öğeler, benzer etiketleri birleştiren Etiketler sayfası ve yazdırılacak duvar kartları.
- **Azure DevOps Services ve Azure DevOps Server 2020 ve sonrası**; Azure DevOps'un sunduğu 13 dilde.

## Başlarken

1. StrideAI'yi [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) üzerinden organizasyonunuza yükleyin veya `.vsix` dosyasını Azure DevOps Server'a yükleyin. Bunun yerine kendi yayıncınızla kendi özel kopyanızı derleyip yayımlamak için [Publish StrideAI privately](../self-publishing.md) (İngilizce) rehberini izleyin.
2. Bir proje yöneticisi **Proje ayarları > StrideAI** sayfasını açar, bir model bağlantısı ekler, **Test models** ve ardından **Save** seçer.
3. Proje menüsünde **StrideAI > Chat**'i açın ve sorun: _"Bugünkü stand-up'ı hazırla"_.

Geliştirici dokümantasyonu İngilizcedir: [README](../../README.md), [mimari](../architecture.md), [CONTRIBUTING](../../CONTRIBUTING.md).

## Desteklenen modeller

Kendi modelinizi ve anahtarınızı getirin; StrideAI ikisini de içermez. Araç çağırmayı (function calling) destekleyen her model çalışır:

| Sağlayıcı | Örnek modeller | Nerede çalışır |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Kendi Azure aboneliğiniz |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | OpenAI bulutu |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Anthropic bulutu |
| OpenAI uyumlu API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | Seçtiğiniz ağ geçidi veya sunucu |
| Yerel çalışma ortamı | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Kendi bilgisayarınız |

Hepsi Azure DevOps Services ve Azure DevOps Server ile çalışır. Uç noktalar, pipeline görevleri ve anahtarların saklandığı yer: [models.md](../models.md) (İngilizce).

## Lisans

StrideAI, [MIT lisansı](../../LICENSE) ile ücretsiz ve açık kaynaktır.
