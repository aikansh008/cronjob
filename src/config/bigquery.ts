import { BigQuery } from "@google-cloud/bigquery";
import path from "path";
import { env } from "./env";

const bigqueryConfig: any = {
  projectId: env.bqProjectId || env.gcpProjectId,
  location: env.bqLocation,
};

// Use key file only in development. In production (Cloud Run), use ADC.
if (env.nodeEnv !== "production") {
  bigqueryConfig.keyFilename = path.resolve(
    process.cwd(),
    process.env.GOOGLE_APPLICATION_CREDENTIALS || "serviceAccountKey.json"
  );
}

export const bigquery = new BigQuery(bigqueryConfig);
