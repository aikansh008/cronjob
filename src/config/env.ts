import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // BigQuery
  gcpProjectId: process.env.GCP_PROJECT_ID,
  bqProjectId: process.env.BIGQUERY_PROJECT_ID || process.env.GCP_PROJECT_ID,
  bqDatasetId: process.env.BIGQUERY_DATASET_ID,
  bqLocation: process.env.BQ_LOCATION || 'US',

  // Google Ads
  googleDeveloperToken: process.env.GOOGLE_DEVELOPER_TOKEN,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  googleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN,
  googleCustomerIds: process.env.GOOGLE_CUSTOMER_IDS,
  googleLoginCustomerId:process.env.GOOGLE_CUSTOMER_LOGIN_ID,

  // Meta Ads
  metaAccessToken: process.env.META_ACCESS_TOKEN,
  metaAppSecret: process.env.META_APP_SECRET,
  metaAppId: process.env.META_APP_ID,
  metaAdAccountId: process.env.META_AD_ACCOUNT_ID,

  // Firebase & Firestore
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID,
  firebaseDatabaseUrl: process.env.FIREBASE_DATABASE_URL,
  firebaseServiceAccountKeyPath: process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH,
  firebaseServiceAccountKeyBase64: process.env.FIREBASE_SERVICE_ACCOUNT_KEY_BASE64,

  // Firestore Collections
  firestoreEnquiriesCollection: process.env.FIRESTORE_ENQUIRIES_COLLECTION || 'enquiries',
  firestoreServiceUsersCollection: process.env.FIRESTORE_SERVICE_USERS_COLLECTION || 'serviceUsers',
  firestoreCustomersCollection: process.env.FIRESTORE_CUSTOMERS_COLLECTION || 'customers',
  firestoreVaulttestCollection: process.env.FIRESTORE_VAULTTEST_COLLECTION || 'vaultUsersTest',

  // Conversion Tracking
  enableConversionTracking: process.env.ENABLE_CONVERSION_TRACKING === 'true',
  conversionLookbackDays: parseInt(process.env.CONVERSION_LOOKBACK_DAYS || '7', 10),
  conversionCompletedStatuses: process.env.CONVERSION_COMPLETED_STATUSES || 'customer,converted,closed_won,completed',
  conversionFailedStatuses: process.env.CONVERSION_FAILED_STATUSES || 'cold_lead,not_interested,lost',
  minRevenueThreshold: parseFloat(process.env.MIN_REVENUE_THRESHOLD || '0'),

  // BigQuery Conversion Tables
  bqConversionDailyTable: process.env.BQ_CONVERSION_DAILY_TABLE || 'campaign_conversion_daily',
  bqUserServicesTable: process.env.BQ_USER_SERVICES_TABLE || 'user_services_daily',
  bqCustomerCampaignTable: process.env.BQ_CUSTOMER_CAMPAIGN_TABLE || 'customer_campaign_mapping',
};
