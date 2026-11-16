import { adapters } from "../packages/source-adapters/src/index.js";
for (const adapter of adapters) {
  try {
    const result = await adapter.search({
      query: "Tetrahymena comparative genomics",
      limit: 3,
    });
    console.log(
      JSON.stringify({
        provider: adapter.name,
        count: result.papers.length,
        papers: result.papers.map((p) => ({
          title: p.title,
          doi: p.doi,
          pmid: p.pmid,
          published: p.published,
        })),
        cursorPresent: !!result.cursor,
      }),
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        provider: adapter.name,
        error: error instanceof Error ? error.message : "failed",
      }),
    );
    process.exitCode = 1;
  }
}
