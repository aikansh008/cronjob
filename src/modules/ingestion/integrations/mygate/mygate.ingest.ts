import { createConversionTables, insertConversionAndProformaDailyWithDelta } from "../../repositories/conversion.repo";
import { collection, query, where, getDocs, documentId } from "firebase/firestore";
import logger from "../../../../utils/logger";

/**
 * Build analytics for all campaigns from Firebase
 */
const buildAllCampaignAnalytics = async (utmSource?: string) => {
  const { db } = await import("../../../../config/firebase");

  const vaultUsersRef = collection(db, "vaultUsers");
  
  // Fetch only users with utm_source present to reduce scan size
  const usersQuery = query(vaultUsersRef, where("utmParams.utm_source", "!=", null));
  const snapshot = await getDocs(usersQuery);

  const campaignMap = new Map<
    string,
    {
      campaign: string;
      totalUsers: number;
      totalCustomers: number;
      totalAmountPaid: number;
      totalServicesCount: number;
      customerServiceIds: string[];
    }
  >();

  const normalize = (value?: string) => (value || "").trim().toLowerCase();
  const normalizedUtmSource = normalize(utmSource);

  snapshot.forEach((userDoc) => {
    const data = userDoc.data();
    const campaign = data?.utmParams?.utm_campaign;
    const source = data?.utmParams?.utm_source;
    
    if (!source || typeof source !== "string") {
      return;
    }
    
    if (utmSource && normalize(source) !== normalizedUtmSource) {
      return;
    }
    
    if (!campaign || typeof campaign !== "string") return;

    if (!campaignMap.has(campaign)) {
      campaignMap.set(campaign, {
        campaign,
        totalUsers: 0,
        totalCustomers: 0,
        totalAmountPaid: 0,
        totalServicesCount: 0,
        customerServiceIds: [],
      });
    }

    const entry = campaignMap.get(campaign)!;
    entry.totalUsers += 1;

    if (data.lifecycle === "customer") {
      entry.totalCustomers += 1;
      const serviceIds = Array.isArray(data.serviceIds) ? data.serviceIds : [];
      entry.totalServicesCount += serviceIds.length;
      entry.customerServiceIds.push(...serviceIds);
    }
  });

  // Fetch service amounts for customers
  const chunkArray = <T,>(items: T[], size: number) => {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  };

  for (const entry of campaignMap.values()) {
    let totalAmountPaid = 0;
    const uniqueServiceIds = Array.from(new Set(entry.customerServiceIds)).filter(Boolean);
    const chunks = chunkArray(uniqueServiceIds, 10);

    for (const chunk of chunks) {
      try {
        const servicesQuery = query(
          collection(db, "vaultServices"),
          where(documentId(), "in", chunk)
        );
        const servicesSnap = await getDocs(servicesQuery);

        servicesSnap.forEach((serviceDoc) => {
          const serviceData = serviceDoc.data();
          const amount = Number(
            serviceData?.amountPaid ??
              serviceData?.totalPaidAmount ??
              serviceData?.totalAmountPaid ??
              0
          ) || 0;
          totalAmountPaid += amount;
        });
      } catch (error) {
        logger.error(`[MyGate Ingest] Error fetching services:`, error);
      }
    }

    entry.totalAmountPaid = totalAmountPaid;
  }

  const campaigns = Array.from(campaignMap.values()).map((entry) => ({
    campaign: entry.campaign,
    totalUsers: entry.totalUsers,
    totalCustomers: entry.totalCustomers,
    conversionRate: entry.totalUsers > 0 ? (entry.totalCustomers / entry.totalUsers) * 100 : 0,
    totalAmountPaid: entry.totalAmountPaid,
    totalServicesCount: entry.totalServicesCount,
  }));

  return campaigns;
};

/**
 * Ingest MyGate/User Analytics from Firebase to BigQuery
 * Fetches campaign data from Firestore (vaultUsers) and stores in BigQuery
 */
export const ingestMyGateAnalytics = async (utmSource?: string) => {
  const dateStr = new Date().toISOString().split("T")[0];
  
  logger.info(`📊 [MyGate Ingest] Starting ingestion for date: ${dateStr}, utmSource: ${utmSource || "ALL"}`);

  try {
    // Fetch campaigns from Firebase
    const campaigns = await buildAllCampaignAnalytics(utmSource);

    logger.info(`✅ [MyGate Ingest] Found ${campaigns.length} campaigns in Firebase`);

    if (campaigns.length === 0) {
      logger.info("⚠️  [MyGate Ingest] No campaigns found to ingest");
      return {
        success: true,
        totalCampaigns: 0,
        message: "No campaigns found"
      };
    }

    // Ensure tables exist
    await createConversionTables();

    // Insert each campaign's data into BigQuery
    for (const campaign of campaigns) {
      logger.info(`💾 [MyGate Ingest] Ingesting campaign: ${campaign.campaign}`);
      
      await insertConversionAndProformaDailyWithDelta({
        campaignId: campaign.campaign,
        campaignName: campaign.campaign,
        date: dateStr,
        totalUsers: campaign.totalUsers,
        totalCustomers: campaign.totalCustomers,
        totalAmountPaid: campaign.totalAmountPaid,
        totalServicesCount: campaign.totalServicesCount,
      });
    }

    logger.info(`✅ [MyGate Ingest] Successfully ingested ${campaigns.length} campaigns to BigQuery`);

    return {
      success: true,
      totalCampaigns: campaigns.length,
      date: dateStr,
      campaigns: campaigns.map(c => c.campaign)
    };

  } catch (error) {
    logger.error("❌ [MyGate Ingest] Error ingesting analytics:", error);
    throw error;
  }
};
