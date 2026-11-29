# Supported providers and models

StrideAI ships with no model and no key. You bring your own: a Project Administrator connects your provider account in **Project settings > StrideAI > Models**, approves the models people may use, and your organization pays the provider directly. Any model name your provider offers works, as long as it supports **tool (function) calling**; the names below are examples.

| Provider (in Settings) | Example models | Endpoint | Where the model runs | Pipeline tasks | Notes |
| --- | --- | --- | --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5`, `o4-mini`, a `model-router` deployment, other Foundry chat deployments with tool calling | Your resource, for example `https://contoso.openai.azure.com` | Your Azure subscription, in the region you chose | Yes | Enter the deployment name. Leave the API version empty for the v1 API, or set one to use the classic deployment URL. Embeddings for wiki search: yes. |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5`, `o4-mini` | Default (`https://api.openai.com/v1`) | OpenAI's cloud | Yes | Embeddings for wiki search: yes. |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Default (`https://api.anthropic.com`), or Claude in Foundry: `https://<resource>.services.ai.azure.com/anthropic` | Anthropic's cloud, or your Azure subscription through Foundry | Yes | No embeddings API: choose another connection for semantic wiki search (keyword search works without one). |
| OpenAI-compatible: OpenRouter | `openai/gpt-4.1`, or any model OpenRouter lists (Google Gemini, Mistral, Llama, DeepSeek and others) | `https://openrouter.ai/api/v1` | OpenRouter and the provider it routes to | Yes | One key for many providers. |
| OpenAI-compatible: LiteLLM | The model names in your LiteLLM config | `http://localhost:4000/v1`, or your server | Your computer or your network, then the providers LiteLLM forwards to | With HTTPS and a key | A gateway: keys, limits and routing live in its config. |
| OpenAI-compatible: vLLM | `meta-llama/Llama-3.1-8B-Instruct` | `http://localhost:8000/v1`, or your server | Your computer or your network | With HTTPS and a key | Start with `--allowed-origins` for your Azure DevOps address. |
| OpenAI-compatible: Ollama | `llama3.1`, `qwen2.5`, `mistral` | `http://localhost:11434/v1` | This computer; nothing leaves it | With HTTPS and a key | Set `OLLAMA_ORIGINS`. See [local models](local-models.md). |
| OpenAI-compatible: LM Studio | `qwen2.5-7b-instruct` | `http://localhost:1234/v1` | This computer; nothing leaves it | With HTTPS and a key | Turn on CORS in the local server settings. |
| OpenAI-compatible: any other | Your gateway's or server's model names | Your base URL ending in `/v1` | Wherever you host it | With HTTPS and a key | A key is optional for the chat. |

Google Gemini and other providers without their own row are reached through an OpenAI-compatible gateway such as OpenRouter or LiteLLM.

Every row works on **Azure DevOps Services** and **Azure DevOps Server** (current, 2022.2 and 2020.1). The chat calls the model from each person's browser, so the browser only needs to reach the endpoint; pipeline tasks call it from your build agent.

## Rules every connection follows

- **Tool calling**: StrideAI reads and changes Azure DevOps through tools, so a model without tool calling can't answer. Very small local models often ignore tools; start at 7 to 8 billion parameters.
- **HTTPS**: the chat accepts plain `http://` only for `localhost` and `127.0.0.1`. Pipeline tasks always need `https://` and an API key.
- **Browser requests (CORS)**: the service must accept requests from your Azure DevOps address. Azure OpenAI, Foundry, OpenAI and Anthropic do; local runtimes need a switch, described in [local models](local-models.md).
- **Fast and Advanced**: mark each approved model **Fast** or **Advanced**. **Auto** sends quick lookups to a Fast model and reviews, planning, writing and bulk changes to an Advanced one. Reasoning models (GPT-5, o-series) get a short reasoning effort for lookups; Anthropic models are called without one.
- **Fallback**: connect several providers side by side; when one model fails or is rate-limited, StrideAI tries another approved model.

## Where keys are kept

- **Project key**: one key per connection, saved in the project's StrideAI settings. Project members can read it through the Azure DevOps API, so use a key you can rotate and set a quota on it with your provider.
- **Personal key**: each person can add their own under **My preferences**. It is stored in their own extension data, which nobody else can read, and it overrides the project key for them.
- **Pipeline tasks**: pass the key as a secret pipeline variable, for example `$(StrideAIKey)`; the task masks it in logs.
- Keys and prompts go only to the endpoint you configured. StrideAI has no server of its own and never sees your key, your prompts or your data.
