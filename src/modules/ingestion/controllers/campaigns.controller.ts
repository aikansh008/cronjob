import { Request, Response, NextFunction } from "express";
import { bigquery } from "../../../config/bigquery";
import { env } from "../../../config/env";
import logger from "../../../utils/logger";
import { runMarketingCronJobs } from "../../../services/cron/marketingCron.service";

const DATASET = env.bqDatasetId;

const formatDate = (dateObj: any): string | null => {
  if (!dateObj) return null;
  if (typeof dateObj === "string") return dateObj;
  if (dateObj.value) return dateObj.value;
  return dateObj.toString();
};

/**
 * Get all campaign data from BigQuery (Google + Meta)
 * GET /api/campaigns?source=google|meta&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&search=text&status=active
 */
export const getAllCampaignsData = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { source, startDate, endDate, search, status } = req.query;

    let whereClause = "WHERE 1=1";
    const params: Record<string, string> = {};

    if (source) {
      whereClause += " AND m.source = @source";
      params.source = source as string;
    }

    if (status) {
      whereClause += " AND m.status = @status";
      params.status = status as string;
    }

    if (search) {
      whereClause += " AND m.campaignName LIKE CONCAT('%', @search, '%')";
      params.search = search as string;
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
        m.source AS source,
        d.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        m.startDate AS startDate,
        m.endDate AS endDate,
        m.medium AS medium,
        d.date AS date,
        d.totalCost AS totalCost,
        d.totalImpressions AS totalImpressions,
        d.totalClicks AS totalClicks,
        d.totalLeads AS totalLeads,
        ROUND(d.totalCost / NULLIF(d.totalLeads, 0), 2) AS costPerLead,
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

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const campaigns = (rows || []).map((r: any) => ({
      source: r.source,
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      status: r.status,
      startDate: formatDate(r.startDate),
      endDate: formatDate(r.endDate),
      medium: r.medium,
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.costPerLead !== null ? Math.round(Number(r.costPerLead) * 100) / 100 : null,
      lastModified: formatDate(r.lastModified),
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        totalRows: campaigns.length,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        campaigns,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaign data:", error);
    next(error);
  }
};

/**
 * Get campaign summary/master data
 * GET /api/campaigns/summary?source=google|meta
 */
export const getCampaignSummary = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { source } = req.query;

    let whereClause = "WHERE 1=1";
    const params: Record<string, string> = {};

    if (source) {
      whereClause += " AND source = @source";
      params.source = source as string;
    }

    const query = `
      SELECT 
        source,
        campaignId,
        campaignName,
        accountId,
        medium,
        status,
        startDate,
        endDate,
        activeDuration,
        lastModified
      FROM \`${DATASET}.campaign_master\`
      ${whereClause}
      ORDER BY campaignName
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
        totalCampaigns: rows.length,
        campaigns: rows,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaign summary:", error);
    next(error);
  }
};

/**
 * Get Google Ads campaign data
 * GET /api/campaigns/google?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getGoogleCampaigns = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE LOWER(m.source) LIKE '%google%'";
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
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        m.startDate AS startDate,
        m.endDate AS endDate,
        COALESCE(s.totalCost, 0) AS totalCost,
        COALESCE(s.totalImpressions, 0) AS totalImpressions,
        COALESCE(s.totalClicks, 0) AS totalClicks,
        COALESCE(s.totalLeads, 0) AS totalLeads,
        m.lastModified AS lastModified
      FROM \`${DATASET}.campaign_master\` m
      LEFT JOIN \`${DATASET}.campaign_summary\` s
        ON m.campaignId = s.campaignId
      WHERE LOWER(m.source) LIKE '%google%'
      ORDER BY m.campaignName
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
        source: "google",
        totalRows: rows.length,
        campaigns: (rows || []).map((r: any) => ({
          campaignId: r.campaignId,
          campaignName: r.campaignName,
          status: r.status,
          startDate: formatDate(r.startDate),
          endDate: formatDate(r.endDate),
          totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
          totalImpressions: Number(r.totalImpressions || 0),
          totalClicks: Number(r.totalClicks || 0),
          totalLeads: Number(r.totalLeads || 0),
          lastModified: formatDate(r.lastModified),
        })),
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching Google campaigns:", error);
    next(error);
  }
};

/**
 * Get specific campaign's daily data (Today - Yesterday based on lastModified)
 * GET /api/campaigns/:campaignId/daily
 * Shows the difference between today's data and yesterday's data
 */
export const getSpecificCampaignDaily = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId } = req.params;
    
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    
    const todayStr = today.toISOString().split('T')[0];
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    // Query to get today's data
    const todayQuery = `
      SELECT 
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) = DATE(@todayDate)
    `;

    // Query to get yesterday's data
    const yesterdayQuery = `
      SELECT 
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) = DATE(@yesterdayDate)
    `;

    // Query campaign info
    const campaignQuery = `
      SELECT 
        source,
        campaignId,
        campaignName,
        status,
        medium,
        startDate,
        endDate
      FROM \`${DATASET}.campaign_master\`
      WHERE campaignId = @campaignId
      LIMIT 1
    `;

    // Execute all queries in parallel
    const [
      [todayRowsResult],
      [yesterdayRowsResult],
      [campaignRows]
    ] = await Promise.all([
      bigquery.query({
        query: todayQuery,
        params: {
          campaignId,
          todayDate: todayStr,
        },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: yesterdayQuery,
        params: {
          campaignId,
          yesterdayDate: yesterdayStr,
        },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: campaignQuery,
        params: { campaignId },
        location: env.bqLocation,
      })
    ]);

    // Extract today and yesterday data
    const todayData = todayRowsResult && todayRowsResult.length > 0 ? todayRowsResult[0] : null;
    const yesterdayData = yesterdayRowsResult && yesterdayRowsResult.length > 0 ? yesterdayRowsResult[0] : null;
    const campaign = campaignRows && campaignRows.length > 0 ? campaignRows[0] : null;

    // Calculate differences (today - yesterday)
    const todayCost = todayData ? Number(todayData.totalCost || 0) : 0;
    const yesterdayCost = yesterdayData ? Number(yesterdayData.totalCost || 0) : 0;
    const diffCost = todayCost - yesterdayCost;

    const todayImpressions = todayData ? Number(todayData.totalImpressions || 0) : 0;
    const yesterdayImpressions = yesterdayData ? Number(yesterdayData.totalImpressions || 0) : 0;
    const diffImpressions = todayImpressions - yesterdayImpressions;

    const todayClicks = todayData ? Number(todayData.totalClicks || 0) : 0;
    const yesterdayClicks = yesterdayData ? Number(yesterdayData.totalClicks || 0) : 0;
    const diffClicks = todayClicks - yesterdayClicks;

    const todayLeads = todayData ? Number(todayData.totalLeads || 0) : 0;
    const yesterdayLeads = yesterdayData ? Number(yesterdayData.totalLeads || 0) : 0;
    const diffLeads = todayLeads - yesterdayLeads;

    // Calculate change percentages
    const costChange = yesterdayCost > 0 ? ((diffCost / yesterdayCost) * 100) : (todayCost > 0 ? 100 : 0);
    const impressionChange = yesterdayImpressions > 0 ? ((diffImpressions / yesterdayImpressions) * 100) : (todayImpressions > 0 ? 100 : 0);
    const clickChange = yesterdayClicks > 0 ? ((diffClicks / yesterdayClicks) * 100) : (todayClicks > 0 ? 100 : 0);
    const leadsChange = yesterdayLeads > 0 ? ((diffLeads / yesterdayLeads) * 100) : (todayLeads > 0 ? 100 : 0);

    const costPerLeadToday = todayLeads > 0 ? todayCost / todayLeads : 0;
    const costPerLeadYesterday = yesterdayLeads > 0 ? yesterdayCost / yesterdayLeads : 0;
    const diffCostPerLead = costPerLeadToday - costPerLeadYesterday;

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: 'daily',
        dateRange: {
          today: todayStr,
          yesterday: yesterdayStr,
          comparison: 'Today - Yesterday',
        },
        campaign: campaign ? {
          campaignId: campaign.campaignId,
          campaignName: campaign.campaignName,
          source: campaign.source,
          medium: campaign.medium,
          status: campaign.status,
        } : null,
        todayMetrics: {
          totalCost: Math.round(todayCost * 100) / 100,
          totalImpressions: todayImpressions,
          totalClicks: todayClicks,
          totalLeads: todayLeads,
          costPerLead: Math.round(costPerLeadToday * 100) / 100,
        },
        yesterdayMetrics: {
          totalCost: Math.round(yesterdayCost * 100) / 100,
          totalImpressions: yesterdayImpressions,
          totalClicks: yesterdayClicks,
          totalLeads: yesterdayLeads,
          costPerLead: Math.round(costPerLeadYesterday * 100) / 100,
        },
        difference: {
          totalCost: Math.round(diffCost * 100) / 100,
          totalImpressions: diffImpressions,
          totalClicks: diffClicks,
          totalLeads: diffLeads,
          costPerLead: Math.round(diffCostPerLead * 100) / 100,
        },
        changePercentage: {
          costChange: Math.round(costChange * 100) / 100,
          impressionChange: Math.round(impressionChange * 100) / 100,
          clickChange: Math.round(clickChange * 100) / 100,
          leadsChange: Math.round(leadsChange * 100) / 100,
          costPerLeadChange: yesterdayLeads > 0 || todayLeads > 0
            ? Math.round(((diffCostPerLead / Math.max(costPerLeadYesterday, 0.01)) * 100) * 100) / 100
            : 0,
        },
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching specific campaign daily data:", error);
    next(error);
  }
};

/**
 * Get specific campaign's 7-day data (Today - 7 days ago based on lastModified)
 * GET /api/campaigns/:campaignId/weekly
 * Shows data from last 7 days based on lastModified timestamp, grouped by date
 */
export const getSpecificCampaignWeekly = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId } = req.params;
    
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 6); // 7 days total (today + 6 days back)
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    // Query to get 7 days of data based on lastModified
    const query = `
      SELECT 
        m.source AS source,
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        m.medium AS medium,
        d.date AS date,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.lastModified) AS firstModified,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) >= DATE(@startDate)
        AND DATE(d.lastModified) <= DATE(@endDate)
      GROUP BY m.source, m.campaignId, m.campaignName, m.status, m.medium, d.date
      ORDER BY d.date DESC
    `;

    const [rows] = await bigquery.query({
      query,
      params: {
        campaignId,
        startDate: startDateStr,
        endDate: endDateStr,
      },
      location: env.bqLocation,
    });

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const weeklyMetrics = (rows || []).map((r: any) => ({
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
      lastModified: formatDate(r.lastModified),
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: '7-days',
        dateRange: {
          startDate: startDateStr,
          endDate: endDateStr,
        },
        campaign: rows.length > 0 ? {
          campaignId: rows[0].campaignId,
          campaignName: rows[0].campaignName,
          source: rows[0].source,
          medium: rows[0].medium,
          status: rows[0].status,
        } : null,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        totalRecords: rows.length,
        weeklyMetrics,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching specific campaign 7-day data:", error);
    next(error);
  }
};

/**
 * Get specific campaign's 30-day data (Or oldest available date if less than 30 days)
 * GET /api/campaigns/:campaignId/monthly
 * Shows data from last 30 days based on lastModified timestamp, grouped by date
 * If less than 30 days of data exists, uses the oldest available date
 */
export const getSpecificCampaignMonthly = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId } = req.params;
    
    const today = new Date();
    let thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29); // 30 days total (today + 29 days back)
    
    // First, find the oldest available data in the database for this campaign
    const oldestDataQuery = `
      SELECT MIN(DATE(lastModified)) AS oldestDate
      FROM \`${DATASET}.campaign_daily_metrics\`
      WHERE campaignId = @campaignId
    `;
    
    const [oldestResults] = await bigquery.query({
      query: oldestDataQuery,
      params: { campaignId },
      location: env.bqLocation,
    });
    
    let startDate = thirtyDaysAgo;
    
    // If oldest data is older than 30 days, use old 30 days range
    // Otherwise use the oldest available date
    if (oldestResults.length > 0 && oldestResults[0].oldestDate) {
      const oldestDate = new Date(oldestResults[0].oldestDate.value);
      if (oldestDate > thirtyDaysAgo) {
        startDate = oldestDate;
      }
    }
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = today.toISOString().split('T')[0];

    // Query to get 30 days (or available) data based on lastModified, grouped by date
    const query = `
      SELECT 
        m.source AS source,
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        m.medium AS medium,
        d.date AS date,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.lastModified) AS firstModified,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) >= DATE(@startDate)
        AND DATE(d.lastModified) <= DATE(@endDate)
      GROUP BY m.source, m.campaignId, m.campaignName, m.status, m.medium, d.date
      ORDER BY d.date DESC
    `;

    const [rows] = await bigquery.query({
      query,
      params: {
        campaignId,
        startDate: startDateStr,
        endDate: endDateStr,
      },
      location: env.bqLocation,
    });

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const monthlyMetrics = (rows || []).map((r: any) => ({
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
      lastModified: formatDate(r.lastModified),
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: '30-days',
        dateRange: {
          startDate: startDateStr,
          endDate: endDateStr,
          note: startDate === thirtyDaysAgo 
            ? '30 days of data available'
            : 'Using oldest available date (less than 30 days available)',
        },
        campaign: rows.length > 0 ? {
          campaignId: rows[0].campaignId,
          campaignName: rows[0].campaignName,
          source: rows[0].source,
          medium: rows[0].medium,
          status: rows[0].status,
        } : null,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        totalRecords: rows.length,
        monthlyMetrics,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching specific campaign 30-day data:", error);
    next(error);
  }
};

/**
 * Get campaign data aggregated by day
 * GET /api/campaigns/daily?days=30&source=google|meta
 */
export const getDailyCampaignData = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { days = '30', source } = req.query;
    const daysCount = parseInt(days as string, 10);
    
    // Calculate start date (days ago from today)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysCount);
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    let whereClause = "WHERE d.date >= DATE(@startDate) AND d.date <= DATE(@endDate)";
    const params: Record<string, string> = {
      startDate: startDateStr,
      endDate: endDateStr,
    };

    if (source) {
      whereClause += " AND LOWER(m.source) LIKE LOWER(@source)";
      params.source = `%${source}%`;
    }

    const query = `
      SELECT 
        m.source AS source,
        d.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        d.date AS date,
        d.totalCost AS totalCost,
        d.totalImpressions AS totalImpressions,
        d.totalClicks AS totalClicks,
        d.totalLeads AS totalLeads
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

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const campaigns = (rows || []).map((r: any) => ({
      source: r.source,
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      status: r.status,
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: 'daily',
        daysCount,
        dateRange: {
          startDate: startDateStr,
          endDate: endDateStr,
        },
        totalRows: campaigns.length,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        campaigns,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching daily campaign data:", error);
    next(error);
  }
};

/**
 * Get campaign data aggregated by week
 * GET /api/campaigns/weekly?weeks=4&source=google|meta
 */
export const getWeeklyCampaignData = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { weeks = '4', source } = req.query;
    const weeksCount = parseInt(weeks as string, 10);
    
    // Calculate start date (weeks ago from today)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - (weeksCount * 7));
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    let whereClause = "WHERE d.date >= DATE(@startDate) AND d.date <= DATE(@endDate)";
    const params: Record<string, string> = {
      startDate: startDateStr,
      endDate: endDateStr,
    };

    if (source) {
      whereClause += " AND LOWER(m.source) LIKE LOWER(@source)";
      params.source = `%${source}%`;
    }

    const query = `
      SELECT 
        m.source AS source,
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        FORMAT_DATE('%Y-%W', d.date) AS week,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.date) AS weekStartDate,
        MAX(d.date) AS weekEndDate
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.source, m.campaignId, m.campaignName, m.status, week
      ORDER BY week DESC, m.campaignName
      LIMIT 1000
    `;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const campaigns = (rows || []).map((r: any) => ({
      source: r.source,
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      status: r.status,
      week: r.week,
      weekStartDate: formatDate(r.weekStartDate),
      weekEndDate: formatDate(r.weekEndDate),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: 'weekly',
        weeksCount,
        dateRange: {
          startDate: startDateStr,
          endDate: endDateStr,
        },
        totalRows: campaigns.length,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        campaigns,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching weekly campaign data:", error);
    next(error);
  }
};

/**
 * Get campaign data aggregated by month
 * GET /api/campaigns/monthly?months=3&source=google|meta
 */
export const getMonthlyCampaignData = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { months = '3', source } = req.query;
    const monthsCount = parseInt(months as string, 10);
    
    // Calculate start date (months ago from today)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - monthsCount);
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    let whereClause = "WHERE d.date >= DATE(@startDate) AND d.date <= DATE(@endDate)";
    const params: Record<string, string> = {
      startDate: startDateStr,
      endDate: endDateStr,
    };

    if (source) {
      whereClause += " AND LOWER(m.source) LIKE LOWER(@source)";
      params.source = `%${source}%`;
    }

    const query = `
      SELECT 
        m.source AS source,
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        FORMAT_DATE('%Y-%m', d.date) AS month,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.date) AS monthStartDate,
        MAX(d.date) AS monthEndDate
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.source, m.campaignId, m.campaignName, m.status, month
      ORDER BY month DESC, m.campaignName
      LIMIT 1000
    `;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    const totalCost = rows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);
    const totalLeads = rows.reduce((sum, r) => sum + (Number(r.totalLeads) || 0), 0);
    const costPerLead = totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0;

    const campaigns = (rows || []).map((r: any) => ({
      source: r.source,
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      status: r.status,
      month: r.month,
      monthStartDate: formatDate(r.monthStartDate),
      monthEndDate: formatDate(r.monthEndDate),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
    }));

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        period: 'monthly',
        monthsCount,
        dateRange: {
          startDate: startDateStr,
          endDate: endDateStr,
        },
        totalRows: campaigns.length,
        summary: {
          totalCost: Math.round(totalCost * 100) / 100,
          totalLeads,
          costPerLead,
        },
        campaigns,
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching monthly campaign data:", error);
    next(error);
  }
};

/**
 * Get Meta Ads campaign data
 * GET /api/campaigns/meta?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getMetaCampaigns = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE LOWER(m.source) LIKE '%meta%'";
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
        m.campaignId AS campaignId,
        m.campaignName AS campaignName,
        m.status AS status,
        m.startDate AS startDate,
        m.endDate AS endDate,
        COALESCE(s.totalCost, 0) AS totalCost,
        COALESCE(s.totalImpressions, 0) AS totalImpressions,
        COALESCE(s.totalClicks, 0) AS totalClicks,
        COALESCE(s.totalLeads, 0) AS totalLeads,
        m.lastModified AS lastModified
      FROM \`${DATASET}.campaign_master\` m
      LEFT JOIN \`${DATASET}.campaign_summary\` s
        ON m.campaignId = s.campaignId
      WHERE LOWER(m.source) LIKE '%meta%'
      ORDER BY m.campaignName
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
        source: "meta",
        totalRows: rows.length,
        campaigns: (rows || []).map((r: any) => ({
          campaignId: r.campaignId,
          campaignName: r.campaignName,
          status: r.status,
          startDate: formatDate(r.startDate),
          endDate: formatDate(r.endDate),
          totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
          totalImpressions: Number(r.totalImpressions || 0),
          totalClicks: Number(r.totalClicks || 0),
          totalLeads: Number(r.totalLeads || 0),
          lastModified: formatDate(r.lastModified),
        })),
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching Meta campaigns:", error);
    next(error);
  }
};

/**
 * Get aggregated campaign metrics by source (for dashboard summary cards)
 * GET /api/campaigns/aggregated/bySource?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getCampaignsBySource = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE 1=1";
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
        m.source AS source,
        COUNT(DISTINCT m.campaignId) AS totalCampaigns,
        ROUND(SUM(d.totalCost), 2) AS totalCost,
        SUM(d.totalLeads) AS totalLeads,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        ROUND(SUM(d.totalClicks) / NULLIF(SUM(d.totalImpressions), 0) * 100, 2) AS ctr,
        ROUND(SUM(d.totalCost) / NULLIF(SUM(d.totalLeads), 0), 2) AS cpl
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.source
      ORDER BY totalCost DESC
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
        summaryBySource: rows || [],
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaigns by source:", error);
    next(error);
  }
};

/**
 * Get aggregated campaign metrics by service/medium
 * GET /api/campaigns/aggregated/byService?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getCampaignsByService = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE 1=1";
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
        COALESCE(m.medium, 'Unknown') AS service,
        COUNT(DISTINCT m.campaignId) AS totalCampaigns,
        ROUND(SUM(d.totalCost), 2) AS totalCost,
        SUM(d.totalLeads) AS totalLeads,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        ROUND(SUM(d.totalClicks) / NULLIF(SUM(d.totalImpressions), 0) * 100, 2) AS ctr,
        ROUND(SUM(d.totalCost) / NULLIF(SUM(d.totalLeads), 0), 2) AS cpl
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.medium
      ORDER BY totalCost DESC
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
        summaryByService: rows || [],
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaigns by service:", error);
    next(error);
  }
};

/**
 * Get campaign summary cards by source (dashboard display)
 * GET /api/campaigns/cards/bySource?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getCampaignCardsbySource = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE 1=1";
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
        m.source AS source,
        COUNT(DISTINCT m.campaignId) AS totalCampaigns,
        ROUND(SUM(d.totalCost), 2) AS totalCost,
        SUM(d.totalLeads) AS totalLeads,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        ROUND(SUM(d.totalClicks) / NULLIF(SUM(d.totalImpressions), 0) * 100, 2) AS ctr,
        ROUND(SUM(d.totalCost) / NULLIF(SUM(d.totalLeads), 0), 2) AS cpl
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.source
      ORDER BY totalCost DESC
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
        cards: (rows || []).map((r: any) => ({
          source: r.source,
          totalCampaigns: Number(r.totalCampaigns || 0),
          totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
          totalLeads: Number(r.totalLeads || 0),
          totalImpressions: Number(r.totalImpressions || 0),
          totalClicks: Number(r.totalClicks || 0),
          ctr: Number(r.ctr || 0),
          cpl: Number(r.cpl || 0),
        })),
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaign cards by source:", error);
    next(error);
  }
};

/**
 * Get campaign summary cards by service/medium (dashboard display)
 * GET /api/campaigns/cards/byService?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getCampaignCardsbyService = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate } = req.query;

    let whereClause = "WHERE 1=1";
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
        COALESCE(m.medium, 'Unknown') AS service,
        COUNT(DISTINCT m.campaignId) AS totalCampaigns,
        ROUND(SUM(d.totalCost), 2) AS totalCost,
        SUM(d.totalLeads) AS totalLeads,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        ROUND(SUM(d.totalClicks) / NULLIF(SUM(d.totalImpressions), 0) * 100, 2) AS ctr,
        ROUND(SUM(d.totalCost) / NULLIF(SUM(d.totalLeads), 0), 2) AS cpl
      FROM \`${DATASET}.campaign_daily_metrics\` d
      LEFT JOIN \`${DATASET}.campaign_master\` m
        ON m.campaignId = d.campaignId
      ${whereClause}
      GROUP BY m.medium
      ORDER BY totalCost DESC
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
        cards: (rows || []).map((r: any) => ({
          service: r.service,
          totalCampaigns: Number(r.totalCampaigns || 0),
          totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
          totalLeads: Number(r.totalLeads || 0),
          totalImpressions: Number(r.totalImpressions || 0),
          totalClicks: Number(r.totalClicks || 0),
          ctr: Number(r.ctr || 0),
          cpl: Number(r.cpl || 0),
        })),
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaign cards by service:", error);
    next(error);
  }
};

/**
 * Get comprehensive dashboard data with service-wise aggregations and campaign details
 * GET /api/campaigns/dashboard?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&search=text&status=active&service=google
 */
export const getDashboardData = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { search, status, service } = req.query;

    const params: Record<string, any> = {};

    // Prepare query for campaigns with aggregated metrics and proforma data
    const query = `
      WITH proforma_totals AS (
        SELECT 
          campaign_id,
          SUM(total_proforma_raised) AS totalProformaRaised,
          SUM(total_customers) AS totalConversions
        FROM \`${DATASET}.proforma_raised\`
        GROUP BY campaign_id
      )
      SELECT 
        m.campaignId,
        m.campaignName,
        m.source,
        m.medium,
        m.status,
        m.startDate,
        m.endDate,
        m.activeDuration,
        COALESCE(s.totalCost, 0) AS totalCost,
        COALESCE(s.totalLeads, 0) AS totalLeads,
        COALESCE(s.totalImpressions, 0) AS totalImpressions,
        COALESCE(s.totalClicks, 0) AS totalClicks,
        SAFE_DIVIDE(s.totalCost, NULLIF(s.totalLeads, 0)) AS costPerLead,
        COALESCE(pt.totalProformaRaised, 0) AS proformaRaised,
        COALESCE(pt.totalConversions, 0) AS totalConversions
      FROM \`${DATASET}.campaign_master\` m
      LEFT JOIN \`${DATASET}.campaign_summary\` s
        ON m.campaignId = s.campaignId
      LEFT JOIN proforma_totals pt
        ON m.campaignId = pt.campaign_id
      WHERE 1=1
        ${status ? "AND m.status = @status" : ""}
        ${search ? "AND m.campaignName LIKE CONCAT('%', @search, '%')" : ""}
        ${service ? "AND LOWER(m.source) LIKE CONCAT('%', LOWER(@service), '%')" : ""}
      ORDER BY m.campaignName
    `;

    // Add filter params
    if (status) params.status = status as string;
    if (search) params.search = search as string;
    if (service) params.service = service as string;

    const [rows] = await bigquery.query({
      query,
      params,
      location: env.bqLocation,
    });

    // Calculate service-wise aggregations
    const serviceAggregations: Record<string, any> = {
      all: {
        totalCampaigns: 0,
        totalCost: 0,
        totalLeads: 0,
        costPerLead: 0,
        conversionRate: 0,
        proformaRaised: 0,
        totalConversions: 0,
      },
    };

    const campaigns = (rows || []).map((r: any) => {
      const source = (r.source || "unknown").toLowerCase();
      const totalCost = Number(r.totalCost || 0);
      const totalLeads = Number(r.totalLeads || 0);
      const proformaRaised = Number(r.proformaRaised || 0);
      const conversions = Number(r.totalConversions || 0);

      // Calculate conversion rate as (conversions / leads) * 100
      const conversionRate = totalLeads > 0 ? (conversions / totalLeads) * 100 : 0;

      // Initialize service aggregation if not exists
      if (!serviceAggregations[source]) {
        serviceAggregations[source] = {
          totalCampaigns: 0,
          totalCost: 0,
          totalLeads: 0,
          costPerLead: 0,
          conversionRate: 0,
          proformaRaised: 0,
          totalConversions: 0,
        };
      }

      // Aggregate for specific service
      serviceAggregations[source].totalCampaigns++;
      serviceAggregations[source].totalCost += totalCost;
      serviceAggregations[source].totalLeads += totalLeads;
      serviceAggregations[source].proformaRaised += proformaRaised;
      serviceAggregations[source].totalConversions += conversions;

      // Aggregate for "all"
      serviceAggregations.all.totalCampaigns++;
      serviceAggregations.all.totalCost += totalCost;
      serviceAggregations.all.totalLeads += totalLeads;
      serviceAggregations.all.proformaRaised += proformaRaised;
      serviceAggregations.all.totalConversions += conversions;

      return {
        service: r.source,
        campaignId: r.campaignId,
        campaignName: r.campaignName,
        source: r.medium || r.source,
        startDate: formatDate(r.startDate),
        endDate: formatDate(r.endDate),
        status: r.status,
        statusDays: Number(r.activeDuration || 0),
        totalCost: Math.round(totalCost * 100) / 100,
        totalLeads: totalLeads,
        cpl: totalLeads > 0 ? Math.round((totalCost / totalLeads) * 100) / 100 : 0,
        conversionRate: Math.round(conversionRate * 10) / 10,
        proformaRaised: Math.round(proformaRaised * 100) / 100,
      };
    });

    // Calculate final metrics for each service
    Object.keys(serviceAggregations).forEach((key) => {
      const agg = serviceAggregations[key];
      agg.costPerLead = agg.totalLeads > 0 
        ? Math.round((agg.totalCost / agg.totalLeads) * 100) / 100 
        : 0;
      agg.totalCost = Math.round(agg.totalCost * 100) / 100;
      agg.proformaRaised = Math.round(agg.proformaRaised * 100) / 100;
      
      // Calculate aggregate conversion rate from total conversions
      agg.conversionRate = agg.totalLeads > 0 
        ? Math.round((agg.totalConversions / agg.totalLeads) * 100 * 10) / 10
        : 0;
      
      // Remove totalConversions from output (internal use only)
      delete agg.totalConversions;
    });

    res.json({
      success: true,
      data: {
        lastSynced: new Date().toISOString(),
        serviceAggregations,
        campaigns,
        filters: {
          search: search || null,
          status: status || null,
          service: service || null,
        },
      },
    });
  } catch (error) {
    logger.error("[Dashboard API] Error fetching dashboard data:", error);
    next(error);
  }
};

export const runMarketingCronController = async (
  req: Request,
  res: Response
) => {
  try {
    const secret = req.headers["x-cron-secret"];
    if (secret !== process.env.CRON_SECRET) {
      return res.status(403).json({ message: "Forbidden" });
    }

    await runMarketingCronJobs();
    return res.status(200).json({ message: "Marketing cron executed" });
  } catch (error) {
    console.error("[CRON] Error", error);
    return res.status(500).json({ message: "Cron failed" });
  }
};

/**
 * Get all time periods (daily, weekly, monthly) for a specific campaign in one call
 * GET /api/campaigns/:campaignId/all-periods
 * - Daily: Today - Yesterday (difference/delta)
 * - Weekly: Last 7 days aggregated
 * - Monthly: Last 30 days (or oldest available if less than 30 days)
 * All based on lastModified timestamp
 */
export const getCampaignAllPeriods = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId } = req.params;
    
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6); // 7 days total
    
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29); // 30 days total
    
    const todayStr = today.toISOString().split('T')[0];
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().split('T')[0];
    const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0];

    // First, find the oldest available data in the database for this campaign
    const oldestDataQuery = `
      SELECT MIN(DATE(lastModified)) AS oldestDate
      FROM \`${DATASET}.campaign_daily_metrics\`
      WHERE campaignId = @campaignId
    `;
    
    const [oldestResults] = await bigquery.query({
      query: oldestDataQuery,
      params: { campaignId },
      location: env.bqLocation,
    });
    
    let monthlyStartDate = thirtyDaysAgo;
    
    // If oldest data is more recent than 30 days ago, use the oldest available date
    if (oldestResults.length > 0 && oldestResults[0].oldestDate) {
      const oldestDate = new Date(oldestResults[0].oldestDate.value);
      if (oldestDate > thirtyDaysAgo) {
        monthlyStartDate = oldestDate;
      }
    }
    
    const monthlyStartDateStr = monthlyStartDate.toISOString().split('T')[0];

    // Query 1: Today's metrics for daily comparison
    const dailyTodayQuery = `
      SELECT 
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) = DATE(@todayDate)
    `;

    // Query 2: Yesterday's metrics for daily comparison
    const dailyYesterdayQuery = `
      SELECT 
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) = DATE(@yesterdayDate)
    `;

    // Query 3: 7-day metrics
    const weeklyQuery = `
      SELECT 
        d.date AS date,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.lastModified) AS firstModified,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) >= DATE(@sevenDaysAgoDate)
        AND DATE(d.lastModified) <= DATE(@todayDate)
      GROUP BY d.date
      ORDER BY d.date DESC
    `;

    // Query 4: 30-day metrics
    const monthlyQuery = `
      SELECT 
        d.date AS date,
        SUM(d.totalCost) AS totalCost,
        SUM(d.totalImpressions) AS totalImpressions,
        SUM(d.totalClicks) AS totalClicks,
        SUM(d.totalLeads) AS totalLeads,
        MIN(d.lastModified) AS firstModified,
        MAX(d.lastModified) AS lastModified
      FROM \`${DATASET}.campaign_daily_metrics\` d
      WHERE d.campaignId = @campaignId
        AND DATE(d.lastModified) >= DATE(@thirtyDaysAgoDate)
        AND DATE(d.lastModified) <= DATE(@todayDate)
      GROUP BY d.date
      ORDER BY d.date DESC
    `;

    // Query 5: Campaign details
    const campaignQuery = `
      SELECT 
        source,
        campaignId,
        campaignName,
        status,
        medium,
        startDate,
        endDate
      FROM \`${DATASET}.campaign_master\`
      WHERE campaignId = @campaignId
      LIMIT 1
    `;

    // Execute all queries in parallel
    const [
      [dailyTodayRows],
      [dailyYesterdayRows],
      [weeklyRows],
      [monthlyRows],
      [campaignRows]
    ] = await Promise.all([
      bigquery.query({
        query: dailyTodayQuery,
        params: { campaignId, todayDate: todayStr },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: dailyYesterdayQuery,
        params: { campaignId, yesterdayDate: yesterdayStr },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: weeklyQuery,
        params: { campaignId, sevenDaysAgoDate: sevenDaysAgoStr, todayDate: todayStr },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: monthlyQuery,
        params: { campaignId, thirtyDaysAgoDate: monthlyStartDateStr, todayDate: todayStr },
        location: env.bqLocation,
      }),
      bigquery.query({
        query: campaignQuery,
        params: { campaignId },
        location: env.bqLocation,
      })
    ]);

    const campaign = campaignRows.length > 0 ? campaignRows[0] : null;
    const dailyTodayData = dailyTodayRows && dailyTodayRows.length > 0 ? dailyTodayRows[0] : null;
    const dailyYesterdayData = dailyYesterdayRows && dailyYesterdayRows.length > 0 ? dailyYesterdayRows[0] : null;

    // Calculate daily metrics (Today - Yesterday)
    const todayCost = dailyTodayData ? Number(dailyTodayData.totalCost || 0) : 0;
    const yesterdayCost = dailyYesterdayData ? Number(dailyYesterdayData.totalCost || 0) : 0;
    const diffCost = todayCost - yesterdayCost;

    const todayImpressions = dailyTodayData ? Number(dailyTodayData.totalImpressions || 0) : 0;
    const yesterdayImpressions = dailyYesterdayData ? Number(dailyYesterdayData.totalImpressions || 0) : 0;
    const diffImpressions = todayImpressions - yesterdayImpressions;

    const todayClicks = dailyTodayData ? Number(dailyTodayData.totalClicks || 0) : 0;
    const yesterdayClicks = dailyYesterdayData ? Number(dailyYesterdayData.totalClicks || 0) : 0;
    const diffClicks = todayClicks - yesterdayClicks;

    const todayLeads = dailyTodayData ? Number(dailyTodayData.totalLeads || 0) : 0;
    const yesterdayLeads = dailyYesterdayData ? Number(dailyYesterdayData.totalLeads || 0) : 0;
    const diffLeads = todayLeads - yesterdayLeads;

    const costPerLeadToday = todayLeads > 0 ? todayCost / todayLeads : 0;
    const costPerLeadYesterday = yesterdayLeads > 0 ? yesterdayCost / yesterdayLeads : 0;
    const diffCostPerLead = costPerLeadToday - costPerLeadYesterday;

    // Calculate change percentages
    const costChange = yesterdayCost > 0 ? ((diffCost / yesterdayCost) * 100) : (todayCost > 0 ? 100 : 0);
    const impressionChange = yesterdayImpressions > 0 ? ((diffImpressions / yesterdayImpressions) * 100) : (todayImpressions > 0 ? 100 : 0);
    const clickChange = yesterdayClicks > 0 ? ((diffClicks / yesterdayClicks) * 100) : (todayClicks > 0 ? 100 : 0);
    const leadsChange = yesterdayLeads > 0 ? ((diffLeads / yesterdayLeads) * 100) : (todayLeads > 0 ? 100 : 0);

    // Format weekly metrics (7 days grouped by date)
    const weeklyMetrics = (weeklyRows || []).map((r: any) => ({
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
      lastModified: formatDate(r.lastModified),
    }));

    // Format monthly metrics (30 days grouped by date)
    const monthlyMetrics = (monthlyRows || []).map((r: any) => ({
      date: formatDate(r.date),
      totalCost: Math.round(Number(r.totalCost || 0) * 100) / 100,
      totalImpressions: Number(r.totalImpressions || 0),
      totalClicks: Number(r.totalClicks || 0),
      totalLeads: Number(r.totalLeads || 0),
      costPerLead: r.totalLeads > 0 
        ? Math.round((Number(r.totalCost) / Number(r.totalLeads)) * 100) / 100 
        : null,
      lastModified: formatDate(r.lastModified),
    }));

    // Calculate totals for weekly
    const weeklyTotalCost = weeklyMetrics.reduce((sum, m) => sum + m.totalCost, 0);
    const weeklyTotalLeads = weeklyMetrics.reduce((sum, m) => sum + m.totalLeads, 0);
    const weeklyCPL = weeklyTotalLeads > 0 ? Math.round((weeklyTotalCost / weeklyTotalLeads) * 100) / 100 : 0;

    // Calculate totals for monthly
    const monthlyTotalCost = monthlyMetrics.reduce((sum, m) => sum + m.totalCost, 0);
    const monthlyTotalLeads = monthlyMetrics.reduce((sum, m) => sum + m.totalLeads, 0);
    const monthlyCPL = monthlyTotalLeads > 0 ? Math.round((monthlyTotalCost / monthlyTotalLeads) * 100) / 100 : 0;

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        campaign: campaign ? {
          campaignId: campaign.campaignId,
          campaignName: campaign.campaignName,
          source: campaign.source,
          medium: campaign.medium,
          status: campaign.status,
          startDate: formatDate(campaign.startDate),
          endDate: formatDate(campaign.endDate),
        } : null,
        periods: {
          daily: {
            label: 'Daily (Today - Yesterday)',
            dateRange: {
              today: todayStr,
              yesterday: yesterdayStr,
              comparison: 'Today - Yesterday',
            },
            todayMetrics: {
              totalCost: Math.round(todayCost * 100) / 100,
              totalImpressions: todayImpressions,
              totalClicks: todayClicks,
              totalLeads: todayLeads,
              costPerLead: Math.round(costPerLeadToday * 100) / 100,
            },
            yesterdayMetrics: {
              totalCost: Math.round(yesterdayCost * 100) / 100,
              totalImpressions: yesterdayImpressions,
              totalClicks: yesterdayClicks,
              totalLeads: yesterdayLeads,
              costPerLead: Math.round(costPerLeadYesterday * 100) / 100,
            },
            difference: {
              totalCost: Math.round(diffCost * 100) / 100,
              totalImpressions: diffImpressions,
              totalClicks: diffClicks,
              totalLeads: diffLeads,
              costPerLead: Math.round(diffCostPerLead * 100) / 100,
            },
            changePercentage: {
              costChange: Math.round(costChange * 100) / 100,
              impressionChange: Math.round(impressionChange * 100) / 100,
              clickChange: Math.round(clickChange * 100) / 100,
              leadsChange: Math.round(leadsChange * 100) / 100,
              costPerLeadChange: yesterdayLeads > 0 || todayLeads > 0
                ? Math.round(((diffCostPerLead / Math.max(costPerLeadYesterday, 0.01)) * 100) * 100) / 100
                : 0,
            },
          },
          weekly: {
            label: 'Weekly (Last 7 Days)',
            dateRange: {
              startDate: sevenDaysAgoStr,
              endDate: todayStr,
            },
            summary: {
              totalCost: Math.round(weeklyTotalCost * 100) / 100,
              totalLeads: weeklyTotalLeads,
              costPerLead: weeklyCPL,
            },
            totalRecords: weeklyMetrics.length,
            metrics: weeklyMetrics,
          },
          monthly: {
            label: 'Monthly (30 Days or Oldest Available)',
            dateRange: {
              startDate: monthlyStartDateStr,
              endDate: todayStr,
              note: monthlyStartDate === thirtyDaysAgo 
                ? 'Full 30 days of data available'
                : 'Using oldest available date (less than 30 days available)',
            },
            summary: {
              totalCost: Math.round(monthlyTotalCost * 100) / 100,
              totalLeads: monthlyTotalLeads,
              costPerLead: monthlyCPL,
            },
            totalRecords: monthlyMetrics.length,
            metrics: monthlyMetrics,
          },
        },
      },
    });
  } catch (error) {
    logger.error("[Campaigns API] Error fetching campaign all periods data:", error);
    next(error);
  }
};
