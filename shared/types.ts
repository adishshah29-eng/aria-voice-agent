// Types used by both the server and the browser.

export interface HealthResponse {
  ok: boolean;
  // Whether each provider has a key set. Never the key itself.
  providers: { gemini: boolean; deepgram: boolean; sarvam: boolean };
}
