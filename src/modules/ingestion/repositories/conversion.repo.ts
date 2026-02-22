import { bigquery } from "../../../config/bigquery";
import logger from "../../../utils/logger";
import { env } from "../../../config/env";
import { ConversionResult } from "../../../services/conversion.service";

const DATASET = env.bqDatasetId || "marketing_dashboard";
const CONVERSION_DAILY_TABLE = "campaign_conversion_daily";
const CUSTOMER_CAMPAIGN_TABLE = "customer_campaign_mapping";
const PROFORMA_RAISED_TABLE = "proforma_raised";

/**
 * Schema for campaign_conversion_daily table
 * Now stores: daily_leads, daily_conversions, amount_raised, services_count
 */
export const getConversionDailySchema = () => [
  { name: "campaign_id", type: "STRING", mode: "REQUIRED" },
  { name: "campaign_name", type: "STRING", mode: "NULLABLE" },
  { name: "date", type: "DATE", mode: "REQUIRED" },
  { name: "daily_leads", type: "INTEGER", mode: "NULLABLE" },
  { name: "daily_conversions", type: "INTEGER", mode: "NULLABLE" },
  { name: "daily_conversion_rate", type: "FLOAT", mode: "NULLABLE" },
  { name: "total_amount_raised", type: "FLOAT", mode: "NULLABLE" },
  { name: "total_services_count", type: "INTEGER", mode: "NULLABLE" },
  { name: "last_updated", type: "TIMESTAMP", mode: "NULLABLE" },
];

/**
 * Schema for customer_campaign_mapping table
 */
export const getCustomerCampaignSchema = () => [
  { name: "customer_id", type: "STRING", mode: "REQUIRED" },
  { name: "campaign_id", type: "STRING", mode: "REQUIRED" },
  { name: "first_conversion_date", type: "DATE", mode: "NULLABLE" },
  { name: "last_conversion_date", type: "DATE", mode: "NULLABLE" },
  { name: "total_revenue", type: "FLOAT", mode: "NULLABLE" },
  { name: "conversion_count", type: "INTEGER", mode: "NULLABLE" },
  { name: "last_updated", type: "TIMESTAMP", mode: "NULLABLE" },
];

/**
 * Schema for conversion table (campaign + date)
 */
/**
 * Schema for proforma_raised table (campaign + date)
 */
export const getProformaRaisedSchema = () => [
  { name: "campaign_id", type: "STRING", mode: "REQUIRED" },
  { name: "campaign_name", type: "STRING", mode: "NULLABLE" },
  { name: "date", type: "DATE", mode: "REQUIRED" },
  { name: "total_users", type: "INTEGER", mode: "NULLABLE" },
  { name: "total_customers", type: "INTEGER", mode: "NULLABLE" },
  { name: "conversion_rate", type: "FLOAT", mode: "NULLABLE" },
  { name: "total_proforma_raised", type: "FLOAT", mode: "NULLABLE" },
  { name: "last_updated", type: "TIMESTAMP", mode: "NULLABLE" },
];

/**
 * Create conversion tables if they don't exist
 * Returns true if table was just created, false if it already existed
 */
export const createConversionTables = async (): Promise<boolean> => {
  try {
    const dataset = bigquery.dataset(DATASET);
    
    // Ensure dataset exists
    const [datasetExists] = await dataset.exists();
    if (!datasetExists) {
      try {
        await bigquery.createDataset(DATASET, { location: env.bqLocation });
        logger.info(`✅ Created dataset ${DATASET}`);
      } catch (createDatasetError: any) {
        if (createDatasetError?.code !== 409) {
          throw createDatasetError;
        }
        logger.info(`✅ Dataset ${DATASET} already exists`);
      }
    }

    // Check if table exists, create only if it doesn't
    const proformaTable = dataset.table(PROFORMA_RAISED_TABLE);
    const [exists] = await proformaTable.exists();
    
    if (!exists) {
      logger.info(`📝 Creating table ${PROFORMA_RAISED_TABLE}...`);
      try {
        await dataset.createTable(PROFORMA_RAISED_TABLE, {
          schema: getProformaRaisedSchema(),
          location: env.bqLocation,
        });
        logger.info(`✅ Created table ${PROFORMA_RAISED_TABLE}`);
      } catch (createTableError: any) {
        if (createTableError?.code !== 409) {
          throw createTableError;
        }
        logger.info(`✅ Table ${PROFORMA_RAISED_TABLE} already exists`);
        return false;
      }
      
      // Verify table was created
      const [nowExists] = await proformaTable.exists();
      if (!nowExists) {
        throw new Error(`Table ${PROFORMA_RAISED_TABLE} creation failed - table does not exist after creation`);
      }
      logger.info(`✅ Verified table ${PROFORMA_RAISED_TABLE} exists`);
      
      return true; // Table was just created
    } else {
      logger.info(`✅ Table ${PROFORMA_RAISED_TABLE} already exists`);
      return false; // Table already existed
    }
  } catch (error) {
    logger.error("Error creating conversion tables:", error);
    throw error;
  }
};

/**
 * Insert daily conversion + proforma raised metrics
 * Uses conversion service daily results (campaign-wise, date-wise)
 */
/**
 * Insert proforma raised using cumulative totals (delta by date)
 */
export const insertConversionAndProformaDailyWithDelta = async (params: {
  campaignId: string;
  campaignName: string;
  date: string; // YYYY-MM-DD
  totalUsers: number;
  totalCustomers: number;
  totalAmountPaid: number;
  totalServicesCount: number;
}): Promise<void> => {
  const {
    campaignId,
    campaignName,
    date,
    totalUsers,
    totalCustomers,
    totalAmountPaid,
    totalServicesCount,
  } = params;

  try {
    const tableJustCreated = await createConversionTables();
    const dataset = bigquery.dataset(DATASET);
    const proformaTable = dataset.table(PROFORMA_RAISED_TABLE);

    // Skip query if table was just created (no previous data)
    let lastProforma: any = {};
    
    if (!tableJustCreated) {
      try {
        const lastProformaQuery = `
          SELECT total_users, total_customers, total_proforma_raised
          FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
          WHERE campaign_id = @campaignId AND date < DATE(@date)
          ORDER BY date DESC
          LIMIT 1
        `;

        const [lastProformaRows] = await bigquery.query({
          query: lastProformaQuery,
          params: { campaignId, date },
          location: env.bqLocation,
        });

        lastProforma = lastProformaRows?.[0] || {};
      } catch (queryError: any) {
        logger.info(`[Conversion] No previous data found for ${campaignId}`);
        lastProforma = {};
      }
    } else {
      logger.info(`[Conversion] Table just created, no previous data`);
    }

    const dailyUsers = Math.max(0, totalUsers - (lastProforma.total_users || 0));
    const dailyCustomers = Math.max(0, totalCustomers - (lastProforma.total_customers || 0));
    const conversionRate = dailyUsers > 0 ? (dailyCustomers / dailyUsers) * 100 : 0;
    const dailyProformaRaised = Math.max(0, totalAmountPaid - (lastProforma.total_proforma_raised || 0));

    const proformaRow = {
      campaign_id: campaignId,
      campaign_name: campaignName,
      date,
      total_users: dailyUsers,
      total_customers: dailyCustomers,
      conversion_rate: conversionRate,
      total_proforma_raised: dailyProformaRaised,
      last_updated: new Date().toISOString(),
    };

    const upsertQuery = `
      CREATE OR REPLACE TABLE \`${DATASET}.${PROFORMA_RAISED_TABLE}\` AS
      SELECT * FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
      WHERE NOT (campaign_id = @campaign_id AND date = DATE(@date))
      UNION ALL
      SELECT
        @campaign_id AS campaign_id,
        @campaign_name AS campaign_name,
        DATE(@date) AS date,
        @total_users AS total_users,
        @total_customers AS total_customers,
        @conversion_rate AS conversion_rate,
        @total_proforma_raised AS total_proforma_raised,
        @last_updated AS last_updated
    `;

    await bigquery.query({
      query: upsertQuery,
      params: {
        campaign_id: proformaRow.campaign_id,
        campaign_name: proformaRow.campaign_name,
        date: proformaRow.date,
        total_users: proformaRow.total_users,
        total_customers: proformaRow.total_customers,
        conversion_rate: proformaRow.conversion_rate,
        total_proforma_raised: proformaRow.total_proforma_raised,
        last_updated: proformaRow.last_updated,
      },
      location: env.bqLocation,
    });

    logger.info(
      `[Conversion] ✅ Inserted conversion/proforma daily delta for ${campaignName} (${date})`
    );
  } catch (error: any) {
    logger.error("[Conversion] Error inserting conversion/proforma delta:", error);
    if (error?.errors) {
      logger.error("[Conversion] BigQuery insert errors:", error.errors);
    }
    throw error;
  }
};

/**
 * Fetch rows from proforma_raised (BigQuery)
 */
export const getProformaRaisedRows = async (params?: {
  campaignId?: string;
  date?: string;
}) => {
  const filters: string[] = [];
  if (params?.campaignId) filters.push("campaign_id = @campaignId");
  if (params?.date) filters.push("date = DATE(@date)");

  const queryParams: Record<string, string> = {};
  if (params?.campaignId) queryParams.campaignId = params.campaignId;
  if (params?.date) queryParams.date = params.date;

  const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const query = `
    SELECT
      campaign_id,
      campaign_name,
      date,
      total_users,
      total_customers,
      conversion_rate,
      total_proforma_raised,
      last_updated
    FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
    ${whereClause}
    ORDER BY date DESC
  `;

  const [rows] = await bigquery.query({
    query,
    params: queryParams,
    location: env.bqLocation,
  });

  return rows || [];
};

/**
 * Fetch campaign-wise daily deltas by subtracting previous date (BigQuery)
 */
export const getCampaignDailyDeltas = async (params?: {
  campaignId?: string;
  date: string;
}) => {
  const filters: string[] = ["date = DATE(@date)"];
  if (params?.campaignId) filters.push("campaign_id = @campaignId");

  const queryParams: Record<string, string> = { date: params?.date as string };
  if (params?.campaignId) queryParams.campaignId = params.campaignId;

  const whereClause = `WHERE ${filters.join(" AND ")}`;

  const query = `
    WITH today AS (
      SELECT
        campaign_id,
        campaign_name,
        date,
        total_users,
        total_customers,
        total_proforma_raised
      FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
      ${whereClause}
    ),
    prev AS (
      SELECT
        campaign_id,
        date,
        total_users,
        total_customers,
        total_proforma_raised
      FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
      WHERE date = DATE_SUB(DATE(@date), INTERVAL 1 DAY)
      ${params?.campaignId ? "AND campaign_id = @campaignId" : ""}
    )
    SELECT
      t.campaign_id,
      t.campaign_name,
      t.date,
      GREATEST(t.total_users - COALESCE(p.total_users, 0), 0) AS daily_users,
      GREATEST(t.total_customers - COALESCE(p.total_customers, 0), 0) AS daily_customers,
      SAFE_DIVIDE(
        GREATEST(t.total_customers - COALESCE(p.total_customers, 0), 0),
        NULLIF(GREATEST(t.total_users - COALESCE(p.total_users, 0), 0), 0)
      ) * 100 AS daily_conversion_rate,
      GREATEST(t.total_proforma_raised - COALESCE(p.total_proforma_raised, 0), 0) AS daily_proforma_raised
    FROM today t
    LEFT JOIN prev p
      ON t.campaign_id = p.campaign_id
    ORDER BY t.campaign_id
  `;

  const [rows] = await bigquery.query({
    query,
    params: queryParams,
    location: env.bqLocation,
  });

  return rows || [];
};

/**
 * Fetch campaign-wise totals and date-wise totals for a date range (BigQuery)
 */
export const getCampaignWiseTotalsByDateRange = async (params: {

  startDate: string;
  endDate: string;
  name?: string;
  id?: string;
}) => {
  const filters: string[] = ["date BETWEEN DATE(@startDate) AND DATE(@endDate)"];
  if (params?.id) filters.push("campaign_id = @id");
  if (params?.name) filters.push("campaign_name = @name");

  const queryParams: Record<string, string> = {
    startDate: params.startDate,
    endDate: params.endDate,
  };
  if (params?.id) queryParams.id = params.id;
  if (params?.name) queryParams.name = params.name;

  const whereClause = `WHERE ${filters.join(" AND ")}`;

  const query = `
    WITH campaign_data AS (
      SELECT
        campaign_id,
        campaign_name,
        date,
        total_users,
        total_customers,
        total_proforma_raised
      FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
      ${whereClause}
    ),
    date_totals AS (
      SELECT
        date,
        SUM(total_users) AS total_users,
        SUM(total_customers) AS total_customers,
        SUM(total_proforma_raised) AS total_proforma_raised
      FROM campaign_data
      GROUP BY date
    )
    SELECT
      c.campaign_id,
      c.campaign_name,
      c.date,
      c.total_users,
      c.total_customers,
      SAFE_DIVIDE(c.total_customers, NULLIF(c.total_users, 0)) * 100 AS conversion_rate,
      c.total_proforma_raised,
      t.total_users AS date_total_users,
      t.total_customers AS date_total_customers,
      SAFE_DIVIDE(t.total_customers, NULLIF(t.total_users, 0)) * 100 AS date_conversion_rate,
      t.total_proforma_raised AS date_total_proforma_raised
    FROM campaign_data c
    JOIN date_totals t USING (date)
    ORDER BY c.date DESC, c.campaign_id
  `;

  const [rows] = await bigquery.query({
    query,
    params: queryParams,
    location: env.bqLocation,
  });

  return rows || [];
};

/**
 * Fetch aggregated proforma_raised metrics (BigQuery)
 */
export const getProformaRaisedAggregate = async (params?: {
  campaignId?: string;
  date?: string;
  startDate?: string;
  endDate?: string;
}) => {
  const filters: string[] = [];
  if (params?.campaignId) filters.push("campaign_id = @campaignId");
  if (params?.date) filters.push("date = DATE(@date)");
  if (params?.startDate && params?.endDate) {
    filters.push("date BETWEEN DATE(@startDate) AND DATE(@endDate)");
  } else if (params?.startDate) {
    filters.push("date >= DATE(@startDate)");
  } else if (params?.endDate) {
    filters.push("date <= DATE(@endDate)");
  }

  const queryParams: Record<string, string> = {};
  if (params?.campaignId) queryParams.campaignId = params.campaignId;
  if (params?.date) queryParams.date = params.date;
  if (params?.startDate) queryParams.startDate = params.startDate;
  if (params?.endDate) queryParams.endDate = params.endDate;

  const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const query = `
    SELECT
      SUM(total_users) AS total_users,
      SUM(total_customers) AS total_customers,
      SUM(total_proforma_raised) AS total_proforma_raised
    FROM \`${DATASET}.${PROFORMA_RAISED_TABLE}\`
    ${whereClause}
  `;

  const [rows] = await bigquery.query({
    query,
    params: queryParams,
    location: env.bqLocation,
  });

  const result = rows?.[0] || {};
  const totalUsers = Number(result.total_users) || 0;
  const totalCustomers = Number(result.total_customers) || 0;
  const conversionRate = totalUsers > 0 ? (totalCustomers / totalUsers) * 100 : 0;

  return {
    totalUsers,
    totalCustomers,
    conversionRate,
    totalProformaRaised: Number(result.total_proforma_raised) || 0,
  };
};

/**
 * Insert daily conversion metrics
 */
export const insertDailyConversionMetrics = async (
  conversions: ConversionResult[]
): Promise<void> => {
  if (conversions.length === 0) {
    logger.info("[Conversion] No conversions to insert");
    return;
  }

  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const rows = conversions.map(conv => ({
      campaign_id: conv.campaign_id,
      campaign_name: conv.campaign_name,
      date: today.toISOString().split("T")[0], // YYYY-MM-DD
      daily_leads: conv.daily_leads,
      daily_conversions: conv.daily_conversions,
      daily_conversion_rate: conv.daily_conversion_rate,
      total_amount_raised: conv.total_amount_raised,
      total_services_count: conv.total_services_count,
      last_updated: new Date().toISOString(),
    }));

    const table = bigquery.dataset(DATASET).table(CONVERSION_DAILY_TABLE);

    logger.info(
      `[Conversion] Inserting ${rows.length} daily conversion records...`
    );

    await table.insert(rows);

    logger.info(
      `[Conversion] ✅ Inserted ${rows.length} daily conversion metrics`
    );
  } catch (error) {
    logger.error("[Conversion] Error inserting daily conversion metrics:", error);
    throw error;
  }
};

/**
 * Merge user service aggregations (who raised what services)
 */
export const mergeUserServiceAggregations = async (
  conversions: ConversionResult[]
): Promise<void> => {
  try {
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];

    // Flatten user service data from all conversions
    const userAggregations: Array<{
      user_id: string;
      campaign_id: string;
      campaign_name: string;
      total_amount_raised: number;
      services_count: number;
      last_updated: string;
    }> = [];

    for (const conv of conversions) {
      for (const user of conv.service_details) {
        userAggregations.push({
          user_id: user.user_id,
          campaign_id: conv.campaign_id,
          campaign_name: conv.campaign_name,
          total_amount_raised: user.total_amount_raised,
          services_count: user.total_services_count,
          last_updated: new Date().toISOString(),
        });
      }
    }

    if (userAggregations.length === 0) {
      logger.info("[Conversion] No user service aggregations to store");
      return;
    }

    // Create or use a user_services_daily table
    const table = bigquery
      .dataset(DATASET)
      .table("user_services_daily");

    logger.info(
      `[Conversion] Inserting ${userAggregations.length} user service aggregations...`
    );

    await table.insert(userAggregations);

    logger.info(
      `[Conversion] ✅ Inserted ${userAggregations.length} user service records`
    );
  } catch (error) {
    logger.error(
      "[Conversion] Error merging user service aggregations:",
      error
    );
    throw error;
  }
};

/**
 * Update campaign_master table with conversion metrics
 * Adds: totalConversions, conversionRate, totalAmountRaised, totalServicesCount
 */
export const updateCampaignMasterWithConversions = async (
  conversions: ConversionResult[]
): Promise<void> => {
  try {
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];

    const updates = conversions
      .map(conv => `
        UPDATE \`marketing_dashboard.campaign_master\`
        SET
          totalConversions = COALESCE(totalConversions, 0) + ${conv.daily_conversions},
          conversionRate = SAFE_DIVIDE(
            COALESCE(totalConversions, 0) + ${conv.daily_conversions},
            COALESCE(totalLeads, 0) + ${conv.daily_leads}
          ),
          totalAmountRaised = COALESCE(totalAmountRaised, 0) + ${conv.total_amount_raised},
          totalServicesCount = COALESCE(totalServicesCount, 0) + ${conv.total_services_count},
          lastConversionDate = '${todayStr}'
        WHERE campaignId = '${conv.campaign_id}'
        AND source IN ('meta', 'google')
      `)
      .join(";");

    if (updates) {
      logger.info("[Conversion] Updating campaign_master with conversion metrics...");

      const options = {
        query: updates,
        location: "us-central1",
      };

      const [job] = await bigquery.createQueryJob(options);
      await job.getQueryResults();

      logger.info(
        `[Conversion] ✅ Updated ${conversions.length} campaigns in campaign_master`
      );
    }
  } catch (error) {
    logger.error("[Conversion] Error updating campaign_master:", error);
    throw error;
  }
};
