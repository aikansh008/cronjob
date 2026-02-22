import { bigquery } from "../../config/bigquery";
import { env } from "../../config/env";

const DATASET = env.bqDatasetId!;
const MASTER_TABLE = "campaign_master";
const SUMMARY_TABLE = "campaign_summary";

interface CampaignData {
  dates: Set<number>;
  campaignName: string;
  totalCost: number;
  totalLeads: number;
  totalImpressions: number;
  totalClicks: number;
}

/**
 * Aggregate campaign data and upsert into BigQuery
 * @param {Map} campaignMap
 */
export const aggregateCampaignData = async (campaignMap: Map<string, CampaignData>) => {
  const updatedCampaignIds = [];

  for (const [campaignId, campaignData] of campaignMap.entries()) {
    const sortedDates = [...campaignData.dates].sort((a, b) => a - b);

    const startDate = new Date(sortedDates[0])
      .toISOString()
      .split("T")[0];

    const endDate = new Date(sortedDates[sortedDates.length - 1])
      .toISOString()
      .split("T")[0];

    const totalCost = campaignData.totalCost || 0;
    const totalLeads = campaignData.totalLeads || 0;


    const masterQuery = `
      MERGE \`${DATASET}.${MASTER_TABLE}\` M
      USING (
        SELECT
          @campaignId AS campaignId,
          @campaignName AS campaignName,
          @accountId AS accountId,
          @source AS source,
          @medium AS medium,
          DATE(@startDate) AS startDate,
          DATE(@endDate) AS endDate,
          @activeDuration AS activeDuration
      ) S
      ON M.campaignId = S.campaignId

      WHEN MATCHED THEN
        UPDATE SET
          campaignName = S.campaignName,
          accountId = S.accountId,
          source = S.source,
          medium = S.medium,
          startDate = LEAST(DATE(M.startDate), DATE(S.startDate)),
          endDate = GREATEST(DATE(M.endDate), DATE(S.endDate)),
          activeDuration = M.activeDuration + S.activeDuration,
          status = 'active',
          lastModified = CURRENT_TIMESTAMP()

      WHEN NOT MATCHED THEN
        INSERT (
          campaignId,
          campaignName,
          accountId,
          source,
          medium,
          startDate,
          endDate,
          status,
          activeDuration,
          added,
          lastModified
        )
        VALUES (
          S.campaignId,
          S.campaignName,
          S.accountId,
          S.source,
          S.medium,
          DATE(S.startDate),
          DATE(S.endDate),
          'active',
          S.activeDuration,
          CURRENT_TIMESTAMP(),
          CURRENT_TIMESTAMP()
        )
    `;

    /* ======================================================
       2️⃣ UPSERT INTO SUMMARY TABLE (metrics)
       ====================================================== */
    const summaryQuery = `
      MERGE \`${DATASET}.${SUMMARY_TABLE}\` S
      USING (
        SELECT
          @campaignId AS campaignId,
          @totalCost AS totalCost,
          @totalLeads AS totalLeads,
          @totalImpressions AS totalImpressions,
          @totalClicks AS totalClicks,
      ) N
      ON S.campaignId = N.campaignId

      WHEN MATCHED THEN
        UPDATE SET
          totalCost = S.totalCost + N.totalCost,
          totalLeads = S.totalLeads + N.totalLeads,
          totalImpressions = S.totalImpressions + N.totalImpressions,
          totalClicks = S.totalClicks + N.totalClicks,
          lastModified = CURRENT_TIMESTAMP()

      WHEN NOT MATCHED THEN
        INSERT (
          campaignId,
          totalCost,
          totalLeads,
          totalImpressions,
          totalClicks,
          added,
          lastModified
        )
        VALUES (
          N.campaignId,
          N.totalCost,
          N.totalLeads,
          N.totalImpressions,
          N.totalClicks,
          CURRENT_TIMESTAMP(),
          CURRENT_TIMESTAMP()
        )
    `;
    const types = {
      campaignId: "STRING",
      campaignName: "STRING",
      accountId: "STRING",
      source: "STRING",
      medium: "STRING",
      startDate: "STRING", 
      endDate: "STRING",
      activeDuration: "INT64",
      totalCost: "FLOAT64",
      totalLeads: "INT64",
      totalImpressions: "INT64",
      totalClicks: "INT64",
    };
    const params = {
      campaignId: campaignId.toString(),
      campaignName: campaignData.campaignName,
      accountId: "default-linkedin-account",
      source: "linkedin",
      medium: "display",
      startDate,
      endDate,
      activeDuration: campaignData.dates.size,
      totalCost,
      totalLeads,
      totalImpressions: campaignData.totalImpressions || 0,
      totalClicks: campaignData.totalClicks || 0,
    };

    // Execute both
    await bigquery.query({ query: masterQuery, location: env.bqLocation!, params, types });
    await bigquery.query({ query: summaryQuery, location: env.bqLocation!, params, types });

    updatedCampaignIds.push(campaignId);
  }

  return updatedCampaignIds;
};
