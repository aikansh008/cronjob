import { ingestGoogleAds } from "../../modules/ingestion/integrations/google/google.ingest";
import { ingestMetaAds } from "../../modules/ingestion/integrations/meta/meta.ingest";
import { ingestMyGateAnalytics } from "../../modules/ingestion/integrations/mygate/mygate.ingest";
import logger from "../../utils/logger";

/**
 * Run all marketing data ingestion jobs
 * - Google Ads
 * - Meta Ads
 * - MyGate Analytics (Firebase users to BigQuery)
 */
export const runMarketingCronJobs = async () => {
  const startTime = Date.now();
  logger.info("🚀 [CRON] Starting marketing data ingestion");

  try {
    // Ingest Google Ads
    logger.info("📊 [CRON] Ingesting Google Ads data...");
    await ingestGoogleAds();
    logger.info("✅ [CRON] Google Ads ingestion completed");

    // Ingest Meta Ads
    logger.info("📊 [CRON] Ingesting Meta Ads data...");
    await ingestMetaAds();
    logger.info("✅ [CRON] Meta Ads ingestion completed");

    // Ingest MyGate Analytics
    logger.info("📊 [CRON] Ingesting MyGate Analytics...");
    await ingestMyGateAnalytics();
    logger.info("✅ [CRON] MyGate Analytics ingestion completed");

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info(`✨ [CRON] All marketing ingestion completed in ${duration}s`);

    return {
      success: true,
      duration: `${duration}s`,
      message: "All marketing data synced successfully"
    };
  } catch (error) {
    logger.error("❌ [CRON] Marketing ingestion failed:", error);
    throw error;
  }
};
