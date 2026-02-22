import { env } from "../config/env";

const DATASET = env.bqDatasetId!;

// Table references
const TABLES = {
  INGESTION_CHECKPOINT: "ingestion_checkpoint",
  CAMPAIGN_DAILY_METRICS: "campaign_daily_metrics",
  CAMPAIGN_SUMMARY: "campaign_summary",
  CAMPAIGN_MASTER: "campaign_master",
  ENQUIRIES_DAILY_METRICS: "enquiries_daily_metrics",
};

/**
 * Validate required parameters in request
 * @param {Array} requiredParams - Array of required parameter names
 * @param {string} source - Request source (body, params, query)
 * @returns {Function} Middleware function
 */
const validateParams = (requiredParams: string[], source = "body") => {
  return (req: any, res: any, next: any) => {
    const missingParams = requiredParams.filter((param) => {
      return (
        !(param in req[source]) ||
        req[source][param] === undefined ||
        req[source][param] === null
      );
    });

    if (missingParams.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Missing required parameters: ${missingParams.join(", ")}`,
      });
    }

    next();
  };
};

/**
 * Attach table references and dataset to request for use in controllers
 * @returns {Function} Middleware function
 */
const attachBigQueryConfig = () => {
  return (req: any, res: any, next: any) => {
    req.dataset = DATASET;
    req.tables = TABLES;
    next();
  };
};

export { validateParams, attachBigQueryConfig, TABLES, DATASET };