import express from "express";
import { ingestGoogleAds } from "../integrations/google/google.ingest";
import { ingestMetaAds } from "../integrations/meta/meta.ingest";
import { ingestMyGateAnalytics } from "../integrations/mygate/mygate.ingest";
import { runMarketingCronJobs } from "../../../services/cron/marketingCron.service";
import logger from "../../../utils/logger";

const router = express.Router();

// Main endpoint for all marketing data ingestion
router.post("/all", async (_, res, next) => {
  try {
    logger.info(" [Manual Trigger] Starting full marketing ingestion...");
    const result = await runMarketingCronJobs();
    
    res.json({
      success: true,
      message: result.message,
      duration: result.duration,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(" [Manual Trigger] Full ingestion failed:", error);
    next(error);
  }
});

// Individual platform endpoints
router.post("/google", async (_, res, next) => {
  try {
    logger.info(" [Manual Trigger] Starting Google Ads sync...");
    await ingestGoogleAds();
    res.json({
      success: true,
      message: "Google Ads sync completed",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(" [Manual Trigger] Google sync failed:", error);
    next(error);
  }
});

router.post("/meta", async (_, res, next) => {
  try {
    logger.info(" [Manual Trigger] Starting Meta Ads sync...");
    await ingestMetaAds();
    res.json({
      success: true,
      message: "Meta Ads sync completed",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(" [Manual Trigger] Meta sync failed:", error);
    next(error);
  }
});

router.post("/mygate", async (_, res, next) => {
  try {
    logger.info(" [Manual Trigger] Starting MyGate Analytics sync...");
    await ingestMyGateAnalytics();
    res.json({
      success: true,
      message: "MyGate Analytics sync completed",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(" [Manual Trigger] MyGate sync failed:", error);
    next(error);
  }
});

export default router;
