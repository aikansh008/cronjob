import { bigquery } from "../config/bigquery";
import { env } from "../config/env";

const DATASET = env.bqDatasetId!;

/**
 * Initialize all BigQuery tables
 */
export async function initializeTables() {
  const tables = [
    createCampaignDailyTable(),
    createCampaignSummaryTable(),
    createCampaignMasterTable(),
    createCheckpointTable(),
    createEnquiryDailyTable(),
  ];

  try {
    await Promise.all(tables);
    console.log("✅ All BigQuery tables initialized");
  } catch (error) {
    console.error("❌ Error initializing tables:", error);
    throw error;
  }
}

async function createCampaignDailyTable() {
  const query = `
    CREATE OR REPLACE TABLE \`${DATASET}.campaign_daily_metrics\` (
      campaignId STRING NOT NULL,
      campaignName STRING,
      source STRING,
      status STRING,
      medium STRING,
      date DATE NOT NULL,
      totalCost FLOAT64,
      totalLeads INT64,
      totalImpressions INT64,
      totalClicks INT64,
      added TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
      lastModified TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
    )
    PARTITION BY date
    CLUSTER BY campaignId, source
    OPTIONS(
      description = "Daily campaign metrics from Google Ads and Meta",
      require_partition_filter = FALSE
    );
  `;

  await bigquery.query({ query, location: env.bqLocation! });
  console.log("✅ campaign_daily_metrics table created");
}

async function createCampaignSummaryTable() {
  const query = `
    CREATE OR REPLACE TABLE \`${DATASET}.campaign_summary\` (
      campaignId STRING NOT NULL,
      campaignName STRING,
      source STRING,
      status STRING,
      medium STRING,
      totalCost FLOAT64,
      totalLeads INT64,
      totalImpressions INT64,
      totalClicks INT64,
      startDate DATE,
      endDate DATE,
      added TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
      lastModified TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
    )
    CLUSTER BY campaignId, source
    OPTIONS(
      description = "Aggregated campaign summary metrics"
    );
  `;

  await bigquery.query({ query, location: env.bqLocation! });
  console.log("✅ campaign_summary table created");
}

async function createCampaignMasterTable() {
  const query = `
    CREATE OR REPLACE TABLE \`${DATASET}.campaign_master\` (
      campaignId STRING NOT NULL,
      campaignName STRING,
      source STRING,
      accountId STRING,
      status STRING,
      medium STRING,
      date DATE NOT NULL,
      totalCost FLOAT64,
      totalLeads INT64,
      totalImpressions INT64,
      totalClicks INT64,
      activeDuration INT64,
      startDate DATE,
      endDate DATE,
      added TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
      lastModified TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
    )
    PARTITION BY date
    CLUSTER BY campaignId, source
    OPTIONS(
      description = "Master campaign data with customer IDs",
      require_partition_filter = FALSE
    );
  `;

  await bigquery.query({ query, location: env.bqLocation! });
  console.log("✅ campaign_master table created");
}

async function createCheckpointTable() {
  const query = `
    CREATE OR REPLACE TABLE \`${DATASET}.ingestion_checkpoint\` (
      source STRING NOT NULL,
      accountId STRING NOT NULL,
      lastSyncedDate DATE NOT NULL,
      lastModified TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
    )
    OPTIONS(
      description = "Tracks last synced date per source/account"
    );
  `;

  await bigquery.query({ query, location: env.bqLocation! });
  console.log("✅ ingestion_checkpoint table created");
}

async function createEnquiryDailyTable() {
  const query = `
    CREATE OR REPLACE TABLE \`${DATASET}.enquiry_daily_metrics\` (
      source STRING NOT NULL,
      propertyName STRING,
      date DATE NOT NULL,
      totalEnquiries INT64,
      totalLeads INT64,
      conversionRate FLOAT64,
      added TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
      lastModified TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
    )
    PARTITION BY date
    CLUSTER BY source, propertyName
    OPTIONS(
      description = "Daily enquiry metrics by source and property",
      require_partition_filter = FALSE
    );
  `;

  await bigquery.query({ query, location: env.bqLocation! });
  console.log("✅ enquiry_daily_metrics table created");
}
