import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { llm, pickModels } from "../lib/llm";

/** Lists Gemini models available to your key and suggests EXTRACT_MODEL / BRIEF_MODEL. */
async function main() {
  const names = await llm().listModels();
  const { flash, pro } = pickModels(names);
  console.log(names.filter((n) => /^gemini-/.test(n)).join("\n"));
  console.log(`\nSuggested:\nEXTRACT_MODEL=${flash}\nBRIEF_MODEL=${pro}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
