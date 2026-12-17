// A fixed source label on a GA4 landing hit, never the referring URL or a search term.
const domains: Record<string, string> = {
  "chatgpt.com": "chatgpt",
  "chat.openai.com": "chatgpt",
  "copilot.microsoft.com": "copilot",
  "gemini.google.com": "gemini",
  "perplexity.ai": "perplexity",
  "claude.ai": "claude",
  "grok.com": "grok",
  "chat.deepseek.com": "deepseek",
  "bing.com": "bing",
};
export function sourceMarker(referrer: string) {
  try {
    const url = new URL(referrer);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return;
    const host = url.hostname.replace(/^www\./, "");
    return Object.prototype.hasOwnProperty.call(domains, host)
      ? domains[host]
      : undefined;
  } catch {
    return;
  }
}
