import { bigquery } from "../../config/bigquery";
import { env } from "../../config/env";
import * as fs from "fs";
import * as readline from "readline";

const DATASET = env.bqDatasetId!;
const DAILY_TABLE = "campaign_daily_metrics";

interface ProcessedRow {
  campaignId: string;
  date: string;
  totalCost: number;
  totalLeads: number;
  totalImpressions: number;
  totalClicks: number;
}

/**
 * Parse CSV line to object
 */
const parseCSVLine = (line: string, headers: string[]): any => {
  const values = line.split(",");
  const obj: any = {};
  headers.forEach((header, index) => {
    obj[header.trim()] = values[index]?.trim() || "";
  });
  return obj;
};

/**
 * Process CSV file and extract campaign data
 * @param {string} filePath - Path to the uploaded CSV file
 */
export const processFileData = async (filePath: string) => {
  const processedData: ProcessedRow[] = [];
  const campaignMap = new Map();
  let unprocessedCount = 0;

  return new Promise((resolve, reject) => {
    const fileStream = fs.createReadStream(filePath);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    });

    let headers: string[] = [];
    let isFirstLine = true;

    rl.on("line", (line: string) => {
      try {
        if (isFirstLine) {
          headers = line.split(",").map((h) => h.trim());
          isFirstLine = false;
          return;
        }

        const row = parseCSVLine(line, headers);
        const campaignId = row.campaignId || row.campaign_id;
        const date = row.date;
        const totalCost = parseFloat(row.totalCost || row.total_cost || 0);
        const totalLeads = parseInt(row.totalLeads || row.total_leads || 0);
        const totalImpressions = parseInt(row.totalImpressions || row.total_impressions || 0);
        const totalClicks = parseInt(row.totalClicks || row.total_clicks || 0);

        if (!campaignId || !date) {
          unprocessedCount++;
          return;
        }

        processedData.push({
          campaignId,
          date,
          totalCost,
          totalLeads,
          totalImpressions,
          totalClicks,
        });

        // Build campaign map for aggregation
        if (!campaignMap.has(campaignId)) {
          campaignMap.set(campaignId, {
            campaignName: row.campaignName || row.campaign_name || campaignId,
            dates: new Set(),
            totalCost: 0,
            totalLeads: 0,
            totalImpressions: 0,
            totalClicks: 0,
          });
        }

        const campaign = campaignMap.get(campaignId);
        campaign.dates.add(new Date(date).getTime());
        campaign.totalCost += totalCost;
        campaign.totalLeads += totalLeads;
        campaign.totalImpressions += totalImpressions;
        campaign.totalClicks += totalClicks;
      } catch (error) {
        unprocessedCount++;
      }
    });

    rl.on("close", () => {
      resolve({ processedData, campaignMap, unprocessedCount });
    });

    rl.on("error", (error: any) => {
      reject(error);
    });
  });
};
