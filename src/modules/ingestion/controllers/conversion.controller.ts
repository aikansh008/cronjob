import { Request, Response, NextFunction } from "express";
import logger from "../../../utils/logger";
//functions to interact with big query and also making the repository layer different from controllers
import { createConversionTables, insertConversionAndProformaDailyWithDelta, getProformaRaisedRows, getProformaRaisedAggregate, getCampaignDailyDeltas, getCampaignWiseTotalsByDateRange } from "../repositories/conversion.repo"; 
import { collection, query, where, getDocs, doc as firestoreDoc, getDoc, documentId } from "firebase/firestore";

export const getUsersByCampaign = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaign, userId } = req.query;

    if (!campaign && !userId) {
      return res.status(400).json({
        success: false,
        error: "campaign or userId query parameter is required",
      });
    }

    logger.info(`[Users API] Fetching users for ${campaign ? `campaign: ${campaign}` : `userId: ${userId}`}`);

    const { db } = await import("../../../config/firebase"); // here db is imported dynamically only when neeeded by the function and not at every time when the Firebase initializes as soon as the file is loaded,so aprt from importing at top it is done intentionally to reduce the time of requests,just retrieving the already-initialized instance, not reinitializing it

    // Collections to query for the users
    const collections = [
      "vaultUsers",
    ];

    const matchingUsers: any[] = []; // to store the matching users

    // Loop through each collection
    for (const collectionName of collections) {
      try {
        const collectionRef = collection(db, collectionName); //  reference to the collection whihch is vaultUsers at this place 
        
        // Build queries based on search criteria
        const queries = []; // Build queries dynamically instead of creating separate endpoints and also fireabse donot 

        
        if (userId) {
          // Query by userId field
          queries.push(query(collectionRef, where("userId", "==", userId)));
        }
        
        if (campaign) {
          // Query by userSource
          queries.push(query(collectionRef, where("userSource", "==", campaign)));
          // Query by utm_source in utmParams
          queries.push(query(collectionRef, where("utmParams.utm_source", "==", campaign)));
          // Query by utm_campaign in utmParams
          queries.push(query(collectionRef, where("utmParams.utm_campaign", "==", campaign)));
        }

        // Execute all queries for this collection
        for (const q of queries) {
          try {
            const snapshot = await getDocs(q);
            
            snapshot.forEach((doc) => {
              const data = doc.data();
              
              // Check if already added so that theri should be not duplicates 
              if (!matchingUsers.find(u => u.id === doc.id && u.collection === collectionName)) {
                matchingUsers.push({
                  id: doc.id,
                  userId: data.userId,
                  name: data.userName || data.name || data.fullName || "Unknown",
                  phoneNumber: data.phoneNumber || data.phoneNos?.[0] || null,
                  serviceIds: data.serviceIds || [],
                  numberOfServices: data.numberOfServices || 0,
                  userSource: data.userSource,
                  utmParams: data.utmParams,
                  collection: collectionName,
                });
              }
            });
          } catch (queryError: any) {
            if (!queryError.message?.includes("index")) {
              logger.error(`Users API Query error in ${collectionName}:`, queryError);
            }
          }
        }

      } catch (error) {
        logger.error(`Users API Error searching ${collectionName}:`, error);
      }
    }

    res.json({
      success: true,
      data: {
        campaign,
        totalUsers: matchingUsers.length,
        users: matchingUsers,
      },
    });
  } catch (error) {
    logger.error("[Users API] Error fetching users by campaign:", error);
    next(error);
  }
};

/* gives three types of data on the basis of 
1-campaign from utm source so that we can track the matching user for a campaign
2-if we want to get all the campaigns users then rather then finding for each campaigns we can get all the users and map thm according to their campaigns and we get the aggregated data 
route /api/users/analytics?campaign=name
*/
const buildUsersAnalytics = async (campaign?: string, userId?: string) => {
  const { db } = await import("../../../config/firebase"); // agin the logic is same that dynamic import to reduce the time of requests
  const matchingUsers: any[] = [];
  const customerLifecycleUsers: any[] = [];
  const vaultUsersRef = collection(db, "vaultUsers");

  if (userId) {
    const q = query(vaultUsersRef, where("userId", "==", userId));
    const snapshot = await getDocs(q);

    snapshot.forEach((userDoc) => {
      const data = userDoc.data();
      matchingUsers.push({
        id: userDoc.id,
        lifecycle: data.lifecycle,
        serviceIds: data.serviceIds || [],
      });
      if (data.lifecycle === "customer") {
        customerLifecycleUsers.push(userDoc.id);
      }
    });
  }

  if (campaign) {
    const queries = [
      query(vaultUsersRef, where("userSource", "==", campaign)),
      query(vaultUsersRef, where("utmParams.utm_source", "==", campaign)),
      query(vaultUsersRef, where("utmParams.utm_campaign", "==", campaign)),
    ];

    for (const q of queries) {
      try {
        const snapshot = await getDocs(q);
        snapshot.forEach((userDoc) => {
          const data = userDoc.data();
          if (!matchingUsers.find((u) => u.id === userDoc.id)) {
            matchingUsers.push({
              id: userDoc.id,
              lifecycle: data.lifecycle,
              serviceIds: data.serviceIds || [],
            });
            if (data.lifecycle === "customer") {
              customerLifecycleUsers.push(userDoc.id);
            }
          }
        });
      } catch (error) {
        logger.error(`Users Analytics API Query error:`, error);
      }
    }
  }

  let totalAmountPaid = 0;
  const userServiceDetails: any[] = [];

  for (const user of matchingUsers) {
    if (user.lifecycle !== "customer") continue;
    if (!user.serviceIds || user.serviceIds.length === 0) continue;

    let userTotalAmount = 0;
    const userServices: any[] = [];

    for (const serviceId of user.serviceIds) {
      try {
        const docRef = firestoreDoc(collection(db, "vaultServices"), serviceId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const serviceData = docSnap.data();
          const amount = Number(serviceData?.amountPaid) || 0;

          userTotalAmount += amount;
          totalAmountPaid += amount;

          userServices.push({
            serviceId: docSnap.id,
            lifecycle: serviceData?.lifecycle || null,
            invoiced: serviceData?.invoiced || false,
            amountPaid: amount,
          });
        }
      } catch (error) {
        logger.error(`Users Analytics API Error fetching service ${serviceId}:`, error);
      }
    }

    userServiceDetails.push({
      userId: user.id,
      totalServices: user.serviceIds.length,
      totalAmountPaid: userTotalAmount,
      services: userServices,
    });
  }

  const totalUsers = matchingUsers.length;
  const totalCustomers = customerLifecycleUsers.length;
  const conversionRate = totalUsers > 0 ? (totalCustomers / totalUsers) * 100 : 0;
  const totalServicesCount = userServiceDetails.reduce(
    (sum, u) => sum + (u.totalServices || 0),
    0
  );

  return {
    totalUsers,
    totalCustomers,
    conversionRate,
    totalAmountPaid,
    totalServicesCount,
    users: userServiceDetails,
  };
};

/**
 * Build analytics for all campaigns with utmParams.utm_campaign and utm_source in the form of map to map each campaign with its users and customers this route may be used to get all the campaigns data at once from firestore
 * route /api/users/analytics/campaigns
 */
const buildAllCampaignAnalytics = async (utmSource?: string) => {
  const { db } = await import("../../../config/firebase");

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

  const normalize = (value?: string) => (value || "").trim().toLowerCase(); // to convert each campaign and source name to lower case and trim spaces
  const normalizedUtmSource = normalize(utmSource);

  snapshot.forEach((userDoc) => {
    const data = userDoc.data();
    const campaign = data?.utmParams?.utm_campaign;
    const source = data?.utmParams?.utm_source;
    
    if (!source || typeof source !== "string") {
      return; // Skip users without utm_source
    }
    
    if (utmSource && normalize(source) !== normalizedUtmSource) {
      return; // Skip this user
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
        logger.error(`Users Analytics API Error fetching :`, error);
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

export const getUsersServiceAnalytics = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaign, userId } = req.query;

    if (!campaign && !userId) {
      return res.status(400).json({
        success: false,
        error: "campaign or userId query parameter is required",
      });
    }

    logger.info(`Users Analytics API Fetching analytics for ${campaign ? `campaign: ${campaign}` : `userId: ${userId}`}`);

    const analytics = await buildUsersAnalytics(
      campaign as string | undefined,
      userId as string | undefined
    );

    res.json({
      success: true,
      data: {
        campaign: campaign || null,
        userId: userId || null,
        apiCallDate: new Date().toISOString(),
        summary: {
          totalUsers: analytics.totalUsers,
          totalCustomers: analytics.totalCustomers,
          conversionRate: analytics.conversionRate,
          totalAmountPaid: analytics.totalAmountPaid,
        },
        users: analytics.users,
      },
    });
  } catch (error) {
    logger.error("Users Analytics API Error fetching :", error);
    next(error);
  }
};

/**
 * Ingest campaign analytics into BigQuery (conversion + proforma_raised)
 * in this we use the already made function buildUsersAnalytics which queries the firestore and gets the data and then we insert 
 * POST /api/users/analytics/ingest
 * Body: { campaign: string, date?: string }
 */
export const ingestUsersAnalytics = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaign, date } = req.body || {};

    if (!campaign) {
      return res.status(400).json({
        success: false,
        error: "campaign is required",
      });
    }

    const analytics = await buildUsersAnalytics(campaign, undefined);
    const dateStr = date || new Date().toISOString().split("T")[0];

    await createConversionTables();

    await insertConversionAndProformaDailyWithDelta({
      campaignId: campaign,
      campaignName: campaign,
      date: dateStr,
      totalUsers: analytics.totalUsers,
      totalCustomers: analytics.totalCustomers,
      totalAmountPaid: analytics.totalAmountPaid,
      totalServicesCount: analytics.totalServicesCount,
    });

    res.json({
      success: true,
      message: "Inserted conversion/proforma daily metrics",
      data: {
        campaign,
        campaignId: campaign,
        date: dateStr,
        totalUsers: analytics.totalUsers,
        totalCustomers: analytics.totalCustomers,
        conversionRate: analytics.conversionRate,
        totalAmountPaid: analytics.totalAmountPaid,
      },
    });
  } catch (error) {
    logger.error("Users Analytics API Error ingesting :", error);
    next(error);
  }
};

/**
 * Ingest analytics for all campaigns into BigQuery (proforma_raised)
 * POST /api/users/analytics/ingest/campaigns
 * Body: { date?: string, utmSource?: string } all the fields are optional
 */
export const ingestAllCampaignAnalytics = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { date, utmSource } = req.body || {};
    const dateStr = date || new Date().toISOString().split("T")[0];

    logger.info(`Ingest All Campaigns Processing with utmSource=${utmSource || "ALL"}`);

    const campaigns = await buildAllCampaignAnalytics(utmSource); // the function we used to get all the camapaigns data from fireestore and then we ingest it in bigquery

    logger.info(`Ingest All Campaigns Found ${campaigns.length} campaigns to ingest`);

    if (campaigns.length === 0) {
      return res.json({
        success: true,
        message: "No campaigns found to ingest",
        data: {
          date: dateStr,
          totalCampaigns: 0,
        },
      });
    }

    await createConversionTables();

    for (const campaign of campaigns) {
      logger.info(`[Ingest All Campaigns] Ingesting campaign: ${campaign.campaign}`);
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

    res.json({
      success: true,
      message: "Inserted conversion/proforma daily metrics for campaigns",
      data: {
        date: dateStr,
        utmSource: utmSource || "ALL",
        totalCampaigns: campaigns.length,
        campaigns: campaigns.map(c => ({
          campaign: c.campaign,
          totalUsers: c.totalUsers,
          totalCustomers: c.totalCustomers,
          totalAmountPaid: c.totalAmountPaid,
        })),
      },
    });
  } catch (error) {
    logger.error("[Users Analytics API] Error ingesting all campaign analytics:", error);
    next(error);
  }
};
/**
 * Get analytics for all campaigns (utmParams.utm_campaign)
 * GET /api/users/analytics/campaigns?aggregate=true 
 * this route basically used to show the aggregated data at the summary card
 */
export const getAllCampaignAnalytics = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { aggregate, utmSource } = req.query;
    const campaigns = await buildAllCampaignAnalytics(utmSource as string | undefined);

    let summary = null;
    if (aggregate === "true") {
      const totals = campaigns.reduce(
        (acc, c) => {
          acc.totalUsers += c.totalUsers;
          acc.totalCustomers += c.totalCustomers;
          acc.totalAmountPaid += c.totalAmountPaid;
          acc.totalServicesCount += c.totalServicesCount;
          return acc;
        },
        { totalUsers: 0, totalCustomers: 0, totalAmountPaid: 0, totalServicesCount: 0 }
      );

      summary = {
        ...totals,
        conversionRate: totals.totalUsers > 0 ? (totals.totalCustomers / totals.totalUsers) * 100 : 0,
      };
    }

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        summary,
        campaigns,
      },
    });
  } catch (error) {
    logger.error("Users Analytics API Error fetching all campaign analytics:", error);
    next(error);
  }
};


/**
 * Get proforma_raised rows from BigQuery
 * GET /api/users/analytics/proforma?campaignId=...&date=YYYY-MM-DD
 */
export const getProformaRaisedFromBigQuery = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId, date } = req.query;
    const rows = await getProformaRaisedRows({  // this is the function from repository layer which interacts with bigquery to get the proforma raised rows
      campaignId: campaignId as string | undefined,
      date: date as string | undefined,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        rows,
      },
    });
  } catch (error) {
    logger.error("Users Analytics API Error fetching proforma_raised rows:", error);
    next(error);
  }
};

/**
 * Get aggregated proforma_raised metrics from BigQuery
 * GET /api/users/analytics/proforma/aggregate?campaignId=...&date=YYYY-MM-DD&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * if date and id not given it gives the overall aggregated data till date
 */
// wrong output 
export const getProformaRaisedAggregateFromBigQuery = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId, date, startDate, endDate } = req.query;
    const summary = await getProformaRaisedAggregate({
      campaignId: campaignId as string | undefined,
      date: date as string | undefined,
      startDate: startDate as string | undefined,
      endDate: endDate as string | undefined,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        summary,
      },
    });
  } catch (error) {
    logger.error("Users Analytics API Error fetching proforma_raised aggregate:", error);
    next(error);
  }
};

/**
 * Get aggregated proforma_raised metrics for a date range
 * GET /api/users/analytics/proforma/aggregate/range?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&campaignId=...
 */
export const getProformaRaisedAggregateByDateRange = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId, startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: "startDate and endDate are required",
      });
    }

    const summary = await getProformaRaisedAggregate({
      campaignId: campaignId as string | undefined,
      startDate: startDate as string,
      endDate: endDate as string,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        startDate,
        endDate,
        campaignId: campaignId || null,
        summary,
      },
    });
  } catch (error) {
    logger.error("[Users Analytics API] Error fetching proforma_raised aggregate range:", error);
    next(error);
  }
};

/**
 * Get campaign-wise daily data by subtracting previous date
 * GET /api/users/analytics/campaigns/daily-delta?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&campaignId=...
 */
export const getCampaignDailyDeltasEndpoint = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { campaignId, date } = req.query;

    if (!date) {
      return res.status(400).json({
        success: false,
        error: "date is required (YYYY-MM-DD)",
      });
    }

    const rows = await getCampaignDailyDeltas({
      campaignId: campaignId as string | undefined,
      date: date as string,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        date,
        campaignId: campaignId || null,
        rows,
      },
    });
  } catch (error) {
    logger.error("[Users Analytics API] Error fetching campaign daily deltas:", error);
    next(error);
  }
};

/**
 * Get campaign-wise data and date-wise totals for a date range
 * GET /api/users/analytics/campaigns/range?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&campaignId=...
 */
export const getCampaignWiseTotalsByDateRangeEndpoint = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { startDate, endDate, name, id } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: "startDate and endDate are required",
      });
    }

    const rows = await getCampaignWiseTotalsByDateRange({
      startDate: startDate as string,
      endDate: endDate as string,
      name: name as string | undefined,
      id: id as string | undefined,
    });

    res.json({
      success: true,
      data: {
        apiCallDate: new Date().toISOString(),
        startDate,
        endDate,
        name: name || null,
        id: id || null,
        rows,
      },
    });
  } catch (error) {
    logger.error("[Users Analytics API] Error fetching campaign-wise range totals:", error);
    next(error);
  }
};
