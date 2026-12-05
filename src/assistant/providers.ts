// What a model connection is, apart from the code that calls it, so settings pages don't load the model client.

export type Provider = "azure" | "openai" | "anthropic" | "compatible";

export const PROVIDERS: Provider[] = ["azure", "openai", "anthropic", "compatible"];

export type ModelTier = "fast" | "smart";

/** One model on one connection, ready to call. */
export interface ModelTarget {
  provider: Provider;
  endpoint: string;
  /** Azure only; empty uses the v1 API. */
  apiVersion?: string;
  apiKey: string;
  model: string;
}

export function endpointRequired(provider: Provider): boolean {
  return provider === "azure" || provider === "compatible";
}

/** Self-hosted OpenAI-compatible servers often run without a key. */
export function keyRequired(provider: Provider): boolean {
  return provider !== "compatible";
}

/** Whether a connection can turn text into vectors: every OpenAI-compatible provider; Anthropic has no embeddings API. */
export function supportsEmbeddings(provider: Provider): boolean {
  return provider !== "anthropic";
}
