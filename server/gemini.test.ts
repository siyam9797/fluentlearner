import { describe, expect, it, vi } from "vitest";
import {
  GeminiError,
  defaultGeminiModel,
  generateGeminiJson,
  listGeminiModels,
} from "./gemini";

const reply = (body: unknown, status = 200) =>
  vi.fn(
    async () => new Response(JSON.stringify(body), { status })
  ) as unknown as typeof fetch;

describe("Gemini client", () => {
  it("lists text models and prefers the newest stable flash model", async () => {
    const fetcher = reply({
      models: [
        {
          name: "models/gemini-2.5-pro",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-2.5-flash",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-2.5-flash-lite",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-3-flash-preview",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/embedding-001",
          supportedGenerationMethods: ["embedContent"],
        },
      ],
    });
    const models = await listGeminiModels("key", fetcher);
    expect(models).not.toContain("embedding-001");
    expect(defaultGeminiModel(models)).toBe("gemini-2.5-flash");
  });

  it("sends the key in a header and reads the JSON answer", async () => {
    const fetcher = reply({
      modelVersion: "gemini-2.5-flash",
      candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
    });
    const result = await generateGeminiJson({
      apiKey: "secret-key",
      model: "gemini-2.5-flash",
      system: "Be brief.",
      parts: [
        { type: "text", text: "hello" },
        { type: "image", mediaType: "image/png", data: "AAAA" },
      ],
      fetcher,
    });
    expect(result).toEqual({ json: { ok: true }, model: "gemini-2.5-flash" });
    const [url, init] = vi.mocked(fetcher).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).not.toContain("secret-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "secret-key"
    );
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[1]).toEqual({
      inlineData: { mimeType: "image/png", data: "AAAA" },
    });
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("explains a reached free limit and a cut-off answer", async () => {
    await expect(
      generateGeminiJson({
        apiKey: "k",
        model: "m",
        system: "",
        parts: [],
        fetcher: reply({ error: { message: "quota" } }, 429),
      })
    ).rejects.toThrow("free usage limit");
    await expect(
      generateGeminiJson({
        apiKey: "k",
        model: "m",
        system: "",
        parts: [],
        fetcher: reply({ candidates: [{ finishReason: "MAX_TOKENS" }] }),
      })
    ).rejects.toBeInstanceOf(GeminiError);
  });
});

describe("generateGeminiJson retries", () => {
  const ok = () =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }],
      }),
      { status: 200 }
    );
  const call = (fetcher: typeof fetch, retries?: number) =>
    generateGeminiJson({
      apiKey: "k",
      model: "m",
      system: "s",
      parts: [{ type: "text", text: "t" }],
      fetcher,
      retries,
      retryDelayMs: 1,
    });

  it("tries again after a 503", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(ok());
    expect((await call(fetcher as any)).json).toEqual({ a: 1 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not retry a usage limit", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 429 }));
    await expect(call(fetcher as any)).rejects.toThrow(/limit/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("gives up after the retries", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 503 }));
    await expect(call(fetcher as any, 1)).rejects.toThrow(/503/);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
