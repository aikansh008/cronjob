import { Router } from "express";
import {
  getAllCampaignsData,
  getCampaignSummary,
  getGoogleCampaigns,
  getMetaCampaigns,
  getCampaignsBySource,
  getCampaignsByService,
  getCampaignCardsbySource,
  getCampaignCardsbyService,
  getDashboardData,
  getDailyCampaignData,
  getWeeklyCampaignData,
  getMonthlyCampaignData,
  getSpecificCampaignDaily,
  getSpecificCampaignWeekly,
  getSpecificCampaignMonthly,
  getCampaignAllPeriods,
} from "../controllers/campaigns.controller";

const router = Router();

// Get dashboard data with service aggregations and campaign details
router.get("/dashboard", getDashboardData);

// Get all campaigns data (Google + Meta) with optional filtering
router.get("/", getAllCampaignsData);

// Get campaign summary/master data
router.get("/summary", getCampaignSummary);

// Get daily campaign data
router.get("/daily", getDailyCampaignData);

// Get weekly aggregated campaign data
router.get("/weekly", getWeeklyCampaignData);

// Get monthly aggregated campaign data
router.get("/monthly", getMonthlyCampaignData);

// Get specific campaign's daily data
router.get("/:campaignId/daily", getSpecificCampaignDaily);

// Get specific campaign's weekly data
router.get("/:campaignId/weekly", getSpecificCampaignWeekly);

// Get specific campaign's monthly data
router.get("/:campaignId/monthly", getSpecificCampaignMonthly);

// Get specific campaign's all periods (daily, weekly, monthly) in one call
router.get("/:campaignId/all-periods", getCampaignAllPeriods);

// Get Google Ads campaigns data
router.get("/google", getGoogleCampaigns);

// Get Meta Ads campaigns data
router.get("/meta", getMetaCampaigns);

// Service-specific endpoints
// LinkedIn campaigns
router.get("/service/linkedin", async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const { bigquery } = await import("../../../config/bigquery");
    const { env } = await import("../../../config/env");
    const DATASET = env.bqDatasetId;

    let whereClause = "WHERE m.medium = 'search' OR m.source = 'linkedin'";
    const params: Record<string, string> = {};

    if (startDate) {
      whereClause += " AND d.date >= DATE(@startDate)";
      params.startDate = startDate as string;
    }

    if (endDate) {
      whereClause += " AND d.date <= DATE(@endDate)";
      params.endDate = endDate as string;
    }

    const query = `
      SELECT 
        d.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.source AS source,
        m.medium AS medium,
        d.date AS date,
        d.totalCost AS totalCost,
        d.totalImpressions AS totalImpressions,
        d.totalClicks AS totalClicks,
        d.totalLeads AS totalLeads,
        d.lastModified AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      ORDER BY d.date DESC, m.campaignName
      LIMIT 1000
    `;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        service: "linkedin",
        totalRows: rows.length,
        campaigns: (rows || []).map((r: any) => {
          const formatDate = (dateObj: any) => {
            if (!dateObj) return null;
            if (typeof dateObj === 'string') return dateObj;
            if (dateObj.value) return dateObj.value;
            return dateObj.toString();
          };
          return {
            campaignId: r.campaignId,
            campaignName: r.campaignName,
            source: r.source,
            medium: r.medium,
            date: formatDate(r.date),
            totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
            totalImpressions: Number(r.totalImpressions || 0),
            totalClicks: Number(r.totalClicks || 0),
            totalLeads: Number(r.totalLeads || 0),
            lastModified: formatDate(r.lastModified),
          };
        }),
      },
    });
  } catch (error) {
    next(error);
  }
});

// MyGate campaigns
router.get("/service/mygate", async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const { bigquery } = await import("../../../config/bigquery");
    const { env } = await import("../../../config/env");
    const DATASET = env.bqDatasetId;

    let whereClause = "WHERE m.medium = 'display' OR m.medium = 'social'";
    const params: Record<string, string> = {};

    if (startDate) {
      whereClause += " AND d.date >= DATE(@startDate)";
      params.startDate = startDate as string;
    }

    if (endDate) {
      whereClause += " AND d.date <= DATE(@endDate)";
      params.endDate = endDate as string;
    }

    const query = `
      SELECT 
        d.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.source AS source,
        m.medium AS medium,
        d.date AS date,
        d.totalCost AS totalCost,
        d.totalImpressions AS totalImpressions,
        d.totalClicks AS totalClicks,
        d.totalLeads AS totalLeads,
        d.lastModified AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      ORDER BY d.date DESC, m.campaignName
      LIMIT 1000
    `;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        service: "mygate",
        totalRows: rows.length,
        campaigns: (rows || []).map((r: any) => {
          const formatDate = (dateObj: any) => {
            if (!dateObj) return null;
            if (typeof dateObj === 'string') return dateObj;
            if (dateObj.value) return dateObj.value;
            return dateObj.toString();
          };
          return {
            campaignId: r.campaignId,
            campaignName: r.campaignName,
            source: r.source,
            medium: r.medium,
            date: formatDate(r.date),
            totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
            totalImpressions: Number(r.totalImpressions || 0),
            totalClicks: Number(r.totalClicks || 0),
            totalLeads: Number(r.totalLeads || 0),
            lastModified: formatDate(r.lastModified),
          };
        }),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Get daily metrics for campaigns
router.get("/dailyMetrics", async (req, res, next) => {
  try {
    const { campaignId, startDate, endDate } = req.query;
    const { bigquery } = await import("../../../config/bigquery");
    const { env } = await import("../../../config/env");

    let whereClause = "WHERE 1=1";
    const params: Record<string, string> = {};

    if (campaignId) {
      whereClause += " AND d.campaignId = @campaignId";
      params.campaignId = campaignId as string;
    }
    if (startDate) {
      whereClause += " AND d.date >= DATE(@startDate)";
      params.startDate = startDate as string;
    }
    if (endDate) {
      whereClause += " AND d.date <= DATE(@endDate)";
      params.endDate = endDate as string;
    }

    const query = `
      SELECT
        d.date,
        d.campaignId,
        m.campaignName,
        m.source,
        d.totalCost AS cost,
        d.totalLeads AS leads,
        d.totalClicks AS clicks,
        d.totalImpressions AS impressions
      FROM \`${env.bqDatasetId}.campaign_daily_metrics\` d
      LEFT JOIN \`${env.bqDatasetId}.campaign_master\` m ON m.campaignId = d.campaignId
      ${whereClause}
      ORDER BY d.date DESC
      LIMIT 1000
    `;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        totalRows: rows.length,
        metrics: (rows || []).map((r: any) => {
          const formatDate = (dateObj: any) => {
            if (!dateObj) return null;
            if (typeof dateObj === 'string') return dateObj;
            if (dateObj.value) return dateObj.value;
            return dateObj.toString();
          };
          return {
            date: formatDate(r.date),
            campaignId: r.campaignId,
            campaignName: r.campaignName,
            source: r.source,
            cost: Math.round(Number(r.cost || 0) * 100) / 100,
            leads: Number(r.leads || 0),
            clicks: Number(r.clicks || 0),
            impressions: Number(r.impressions || 0),
          };
        }),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Get facets (distinct values) for campaigns
router.get("/facets", async (req, res, next) => {
  try {
    const { bigquery } = await import("../../../config/bigquery");
    const { env } = await import("../../../config/env");

    const query = `
      SELECT
        ARRAY_AGG(DISTINCT source IGNORE NULLS) AS sources,
        ARRAY_AGG(DISTINCT status IGNORE NULLS) AS statuses
      FROM \`${env.bqDatasetId}.campaign_master\`
    `;

    const [rows] = await bigquery.query({
      query,
      location: env.bqLocation,
    });

    const facets = {
      sources: rows?.[0]?.sources || [],
      statuses: rows?.[0]?.statuses || [],
    };

    res.json(facets);
  } catch (error) {
    next(error);
  }
});

// Get last synced timestamp
router.get("/lastSyncedStamp", async (req, res, next) => {
  try {
    const { bigquery } = await import("../../../config/bigquery");
    const { env } = await import("../../../config/env");

    const query = `
      SELECT MAX(lastModified) AS lastSync
      FROM \`${env.bqDatasetId}.campaign_daily_metrics\`
    `;

    const [rows] = await bigquery.query({
      query,
      location: env.bqLocation,
    });

    const lastSync = rows?.[0]?.lastSync || new Date();
    res.json(lastSync);
  } catch (error) {
    next(error);
  }
});

// Aggregated endpoints
router.get("/aggregated/bySource", getCampaignsBySource);
router.get("/aggregated/byService", getCampaignsByService);

// Card summary endpoints (for dashboard cards display)
router.get("/cards/bySource", getCampaignCardsbySource);
router.get("/cards/byService", getCampaignCardsbyService);

export default router;
