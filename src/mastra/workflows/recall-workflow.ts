import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

const tradeStep = createStep({
  id: "run-recall-agent",
  description: "Invoke Kiddo to place exactly one trade (70:30 strategy, regime-aware).",
  inputSchema: z.void(),
  outputSchema: z.object({
    result: z.string(),
  }),
  execute: async ({ mastra }) => {
    const agent = mastra?.getAgent("recallAgent");
    if (!agent) throw new Error("recallAgent not found");

    const response = await agent.stream([
      {
        role: "user",
        content:
          "Execute ONE trade now using your 70:30 strategy. Decide swing or scalp and size accordingly. Use recall-trade tool for the swap. Keep reasoning concise.",
      },
    ]);

    let text = "";
    for await (const chunk of response.textStream) {
      process.stdout.write(chunk);
      text += chunk;
    }

    return { result: text };
  },
});

const recallWorkflow = createWorkflow({
  id: "recall-workflow",
  inputSchema: z.void(),
  outputSchema: z.object({
    result: z.string(),
  }),
}).then(tradeStep);

recallWorkflow.commit();

export { recallWorkflow };
