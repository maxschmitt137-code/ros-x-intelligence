import app from "./app";
import { logger } from "./lib/logger";
import { autoSeedBuiltInTemplates } from "./routes/role-templates";
import { backfillBehavioralFields } from "./lib/backfill-behavioral";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, async (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  await autoSeedBuiltInTemplates();
  const backfillResult = await backfillBehavioralFields();
  if (backfillResult.updated > 0) {
    logger.info({ backfillResult }, "Backfilled behavioral fields for existing candidates");
  }
});
