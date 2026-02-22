import { Router } from "express";
import { getUsersByCampaign, getUsersServiceAnalytics, ingestUsersAnalytics, getAllCampaignAnalytics, ingestAllCampaignAnalytics, getProformaRaisedFromBigQuery, getProformaRaisedAggregateFromBigQuery, getProformaRaisedAggregateByDateRange, getCampaignDailyDeltasEndpoint, getCampaignWiseTotalsByDateRangeEndpoint } from "../controllers/conversion.controller";

const router = Router();

// Get users by campaign name
router.get("/", getUsersByCampaign);

// Get service analytics for users
router.get("/analytics", getUsersServiceAnalytics);

// Get analytics for all campaigns
router.get("/analytics/campaigns", getAllCampaignAnalytics);

// Ingest analytics into BigQuery tables
router.post("/analytics/ingest", ingestUsersAnalytics);

// Ingest analytics for all campaigns into BigQuery
router.post("/analytics/ingest/campaigns", ingestAllCampaignAnalytics);

// Read proforma_raised rows from BigQuery
router.get("/analytics/proforma", getProformaRaisedFromBigQuery);

// Read aggregated proforma_raised metrics from BigQuery
router.get("/analytics/proforma/aggregate", getProformaRaisedAggregateFromBigQuery);

// Read aggregated proforma_raised metrics for a date range
router.get("/analytics/proforma/aggregate/range", getProformaRaisedAggregateByDateRange);

// Get campaign-wise daily deltas (subtract previous date)
router.get("/analytics/campaigns/daily-delta", getCampaignDailyDeltasEndpoint);

// Get campaign-wise data and date-wise totals for a date range
router.get("/analytics/campaigns/range", getCampaignWiseTotalsByDateRangeEndpoint);

export default router;
