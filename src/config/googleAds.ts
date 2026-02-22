import { GoogleAdsApi } from "google-ads-api";
import { env } from "./env";

export const googleAdsClient = new GoogleAdsApi({
  client_id: env.googleClientId!,
  client_secret: env.googleClientSecret!,
  developer_token: env.googleDeveloperToken!,
  // refresh_token should be provided when creating a customer instance
});
