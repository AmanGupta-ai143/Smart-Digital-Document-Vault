const { GoogleGenAI } = require("@google/genai");

/**
 * The documentation AI client: one place for model choice, timeouts, controlled retries, rate-limit
 * handling and usage accounting. It is deliberately separate from utils/aiService.js (the document
 * vault's helper) so the two can be tuned independently.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const settings = () => ({
  model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL || "gemini-2.5-flash-lite",
  timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 60000,
  maxAttempts: 4,
});

const isAiConfigured = () => !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "your_gemini_api_key";

/** 429 and 5xx are temporary; a bad request or a safety block is not worth repeating. */
function classify(err) {
  const text = `${err?.status || ""} ${err?.message || ""}`;
  const temporary = /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|timed out|ECONNRESET|ETIMEDOUT|fetch failed/i.test(text);
  return Object.assign(err, { retryable: temporary, userMessage: temporary ? "The AI service is busy or unreachable. Please try again shortly." : "The AI service could not complete this request." });
}

function parseJson(text) {
  const cleaned = String(text || "").replace(/```json|```/g, "").trim();
  if (!cleaned) throw Object.assign(new Error("AI returned an empty response."), { retryable: true });
  try {
    return JSON.parse(cleaned);
  } catch {
    throw Object.assign(new Error("AI returned text that is not valid JSON."), { retryable: true });
  }
}

/**
 * @param {{ call?: Function }} [overrides] tests inject `call(model, request)` instead of reaching Gemini
 */
function createAiClient(overrides = {}) {
  const cfg = settings();
  let sdk = null;
  const call =
    overrides.call ||
    (async (model, { system, prompt, maxOutputTokens, signal }) => {
      sdk = sdk || new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const res = await sdk.models.generateContent({
        model,
        contents: prompt,
        config: { systemInstruction: system, responseMimeType: "application/json", maxOutputTokens: maxOutputTokens * 3, temperature: 0.2, thinkingConfig: { thinkingBudget: 0 }, abortSignal: signal },
      });
      return { text: res.text, usage: { input: res.usageMetadata?.promptTokenCount || 0, output: res.usageMetadata?.candidatesTokenCount || 0 } };
    });

  /** Returns { data, usage, model }. Throws an error with `retryable` and a safe `userMessage`. */
  async function generateJson({ system, prompt, maxOutputTokens = 1500 }) {
    const plan = [cfg.model, cfg.model, cfg.fallbackModel, cfg.fallbackModel].slice(0, cfg.maxAttempts);
    let lastError;
    for (let i = 0; i < plan.length; i++) {
      if (i > 0) await sleep(overrides.noDelay ? 0 : 1000 * 2 ** (i - 1));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      try {
        const out = await call(plan[i], { system, prompt, maxOutputTokens, signal: controller.signal });
        const data = parseJson(out.text);
        return { data, usage: out.usage || { input: 0, output: 0 }, model: plan[i] };
      } catch (err) {
        lastError = classify(err);
        if (controller.signal.aborted) lastError.retryable = true;
        console.error(`[ai] attempt ${i + 1}/${plan.length} on ${plan[i]} failed: ${String(err.message).slice(0, 120)}`);
        if (!lastError.retryable) break;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  return { generateJson };
}

let shared = null;
const getAiClient = () => (shared = shared || createAiClient());

module.exports = { createAiClient, getAiClient, isAiConfigured, classify };
