import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { requireEnv } from "./config";
import type { RunStats } from "./runs";

/** Provider-agnostic interface: swap Gemini for another provider by implementing this. */
export interface LLM {
  /** Structured JSON generation, validated with zod. Retries once on schema failure. */
  json<S extends z.ZodType>(opts: JsonOpts<S>): Promise<{ data: z.infer<S>; usage: Usage }>;
  text(opts: { model: string; system?: string; prompt: string; stats?: RunStats }): Promise<{ text: string; usage: Usage }>;
  listModels(): Promise<string[]>;
}

export type Usage = { tokensIn: number; tokensOut: number };
export type JsonOpts<S extends z.ZodType> = {
  model: string;
  system?: string;
  prompt: string;
  schema: S;
  stats?: RunStats;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Serial queue with a minimum gap between calls (free-tier friendly) + backoff on 429/503. */
class Limiter {
  private last = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private minGapMs: number) {}
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(async () => {
      const wait = this.last + this.minGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        return await fn();
      } finally {
        this.last = Date.now();
      }
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
}

const isRateLimit = (e: unknown) => /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|overloaded/i.test(String((e as Error)?.message ?? e));

class GeminiLLM implements LLM {
  private ai = new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY") });
  private limiter = new Limiter(Number(process.env.LLM_MIN_GAP_MS ?? 4000));

  private async call(model: string, system: string | undefined, prompt: string, json?: object) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.limiter.run(() =>
          this.ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction: system,
              ...(json ? { responseMimeType: "application/json", responseJsonSchema: json } : {}),
            },
          }),
        );
      } catch (e) {
        if (attempt >= 4 || !isRateLimit(e)) throw e;
        await sleep(5000 * 2 ** attempt);
      }
    }
  }

  private track(stats: RunStats | undefined, res: { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }): Usage {
    const u = { tokensIn: res.usageMetadata?.promptTokenCount ?? 0, tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0 };
    if (stats) {
      stats.llm_calls += 1;
      stats.tokens_in += u.tokensIn;
      stats.tokens_out += u.tokensOut;
    }
    return u;
  }

  async json<S extends z.ZodType>({ model, system, prompt, schema, stats }: JsonOpts<S>) {
    const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
    delete jsonSchema.$schema;
    let lastErr = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const p = attempt === 0 ? prompt : `${prompt}\n\nYour previous reply failed validation: ${lastErr}\nReturn ONLY valid JSON matching the schema.`;
      const res = await this.call(model, system, p, jsonSchema);
      const usage = this.track(stats, res);
      try {
        return { data: schema.parse(JSON.parse(res.text ?? "")) as z.infer<S>, usage };
      } catch (e) {
        lastErr = (e as Error).message.slice(0, 500);
      }
    }
    throw new Error(`LLM output failed schema validation twice: ${lastErr}`);
  }

  async text({ model, system, prompt, stats }: { model: string; system?: string; prompt: string; stats?: RunStats }) {
    const res = await this.call(model, system, prompt);
    return { text: res.text ?? "", usage: this.track(stats, res) };
  }

  async listModels() {
    const names: string[] = [];
    const pager = await this.ai.models.list();
    for await (const m of pager) if (m.name) names.push(m.name.replace(/^models\//, ""));
    return names;
  }
}

let _llm: LLM | null = null;
export function llm(): LLM {
  if (!_llm) {
    const provider = process.env.LLM_PROVIDER ?? "gemini";
    if (provider !== "gemini") throw new Error(`Unsupported LLM_PROVIDER "${provider}" (implement the LLM interface in lib/llm.ts)`);
    _llm = new GeminiLLM();
  }
  return _llm;
}

export const extractModel = () => requireEnv("EXTRACT_MODEL");
export const briefModel = () => requireEnv("BRIEF_MODEL");

/** Pick the newest Flash-class and Pro-class model names from a models list. */
export function pickModels(names: string[]) {
  const usable = names.filter((n) => /^gemini-/.test(n) && !/(embedding|image|tts|live|audio|vision|thinking-exp|exp|preview-\d{2}-\d{2}|lite)/i.test(n));
  const ver = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const best = (kind: RegExp) => usable.filter((n) => kind.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0];
  return { flash: best(/flash/i), pro: best(/pro/i) };
}
