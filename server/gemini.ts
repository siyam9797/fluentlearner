/** A small client for Google's Gemini API (REST), used for AI marking. */

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export type Part =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: string; data: string };

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
  }
}

type Fetcher = typeof fetch;

async function request(
  apiKey: string,
  path: string,
  init: RequestInit = {},
  fetcher: Fetcher = fetch
) {
  const response = await fetcher(`${BASE}/${path}`, {
    ...init,
    headers: {
      "x-goog-api-key": apiKey,
      "content-type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(120_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (body as { error?: { message?: string } } | null)?.error
      ?.message;
    throw new GeminiError(
      response.status === 429
        ? "Gemini's free usage limit was reached. Try again later or choose another model."
        : response.status === 400 || response.status === 403
          ? `Gemini rejected the request${detail ? `: ${detail}` : ""}`
          : `Gemini service error (${response.status})`,
      response.status
    );
  }
  return body as Record<string, any>;
}

/** Models that can write text with this key, best default first. */
export async function listGeminiModels(apiKey: string, fetcher?: Fetcher) {
  const names: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const body = await request(
      apiKey,
      `models?pageSize=100${pageToken ? `&pageToken=${pageToken}` : ""}`,
      {},
      fetcher
    );
    for (const model of body.models ?? []) {
      if (
        String(model.name).startsWith("models/gemini-") &&
        (model.supportedGenerationMethods ?? []).includes("generateContent")
      )
        names.push(String(model.name).slice("models/".length));
    }
    pageToken = body.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return names.sort(
    (a, b) => modelRank(b) - modelRank(a) || a.localeCompare(b)
  );
}

/**
 * Stable "flash" models of the newest version come first; previews, experiments and
 * special-purpose models come last.
 */
function modelRank(name: string) {
  const match = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/.exec(name);
  if (!match) return -1;
  return Number(match[1]) * 10 + (match[2] ? 0 : 1);
}

export function defaultGeminiModel(models: string[]) {
  return models.find(name => modelRank(name) >= 0) ?? models[0] ?? null;
}

export type JsonSchema = Record<string, unknown>;

/** One request that must answer in JSON; returns the parsed JSON and the model used. */
export async function generateGeminiJson(options: {
  apiKey: string;
  model: string;
  system: string;
  parts: Part[];
  schema?: JsonSchema;
  fetcher?: Fetcher;
}) {
  const body = await request(
    options.apiKey,
    `models/${encodeURIComponent(options.model)}:generateContent`,
    {
      method: "POST",
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.system }] },
        contents: [
          {
            role: "user",
            parts: options.parts.map(part =>
              part.type === "text"
                ? { text: part.text }
                : { inlineData: { mimeType: part.mediaType, data: part.data } }
            ),
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
          ...(options.schema && { responseSchema: options.schema }),
        },
      }),
    },
    options.fetcher
  );
  const blocked = body.promptFeedback?.blockReason;
  if (blocked) throw new GeminiError("Gemini declined to mark this attempt.");
  const candidate = body.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS")
    throw new GeminiError("The AI response was cut off.");
  const text = (candidate?.content?.parts ?? [])
    .map((part: { text?: string }) => part.text ?? "")
    .join("");
  if (!text.trim()) throw new GeminiError("Gemini returned an empty result.");
  try {
    return {
      json: JSON.parse(text) as unknown,
      model: String(body.modelVersion ?? options.model),
    };
  } catch {
    throw new GeminiError("Gemini returned an unreadable result.");
  }
}

/** A tiny real request, so a model that can't be used on this key is caught when chosen. */
export async function testGeminiModel(
  apiKey: string,
  model: string,
  fetcher?: Fetcher
) {
  await generateGeminiJson({
    apiKey,
    model,
    system: 'Reply with the JSON {"ok": true}.',
    parts: [{ type: "text", text: "ping" }],
    fetcher,
  });
}
