import {
  fullText,
  scienceNews,
} from "../packages/source-adapters/src/reader.js";
import { OpenAlex } from "../packages/source-adapters/src/index.js";
for (const [name, run] of [
  [
    "Europe PMC",
    async () => {
      const article = await fullText("10.1186/1471-2164-9-562");
      return {
        available: article.available,
        sections: article.sections.length,
        source: article.source,
      };
    },
  ],
  [
    "Official news RSS",
    async () => {
      const { items, warnings } = await scienceNews();
      return {
        count: items.length,
        first: items[0]?.title,
        url: items[0]?.url,
        warnings,
      };
    },
  ],
  [
    "Followed source",
    async () => {
      const page = await new OpenAlex().search({
        query: "",
        sourceIds: ["S137773608"],
        limit: 2,
      });
      return {
        count: page.papers.length,
        titles: page.papers.map((p) => p.title),
      };
    },
  ],
] as const) {
  try {
    console.log(name, JSON.stringify(await run()));
  } catch (error) {
    console.log(name, error instanceof Error ? error.message : "failed");
    process.exitCode = 1;
  }
}
