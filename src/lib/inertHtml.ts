// Pages enforce Trusted Types (see the CSP in webpack.config.js): an HTML string reaches a parser only through a named policy.
// This policy only feeds DOMParser, whose documents are inert (scripts never run, nothing loads), so it passes text through.

/** An opaque TrustedHTML object at runtime; parseFromString accepts it where the DOM types say string. */
type TrustedHtml = string & { readonly trusted: unique symbol };

interface PolicyFactory {
  createPolicy(name: string, rules: { createHTML(input: string): string }): { createHTML(input: string): TrustedHtml };
}

const policy = (globalThis as { trustedTypes?: PolicyFactory }).trustedTypes?.createPolicy("strideai-inert", {
  createHTML: (input) => input,
});

/** Parses markup into a detached, inert document, for reading text out of work item HTML and test steps. */
export function parseInert(markup: string, type: DOMParserSupportedType): Document {
  return new DOMParser().parseFromString(policy ? policy.createHTML(markup) : markup, type);
}
