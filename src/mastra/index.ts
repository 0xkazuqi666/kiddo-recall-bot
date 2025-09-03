import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { PinoLogger } from "@mastra/loggers";

import { recallAgent } from "./agents/recall-agent";
import { recallWorkflow } from "./workflows/recall-workflow";

export const mastra = new Mastra({
  agents: { recallAgent },
  workflows: { recallWorkflow },
  storage: new LibSQLStore({
    url: "file:mastra.db", // persistent storage biar memory/thread ga hilang tiap restart
  }),
  logger: new PinoLogger({ name: "Mastra", level: "info" }),
});
