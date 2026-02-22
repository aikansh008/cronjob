/**
 * Conversion Result Type
 * Represents a daily conversion record for a campaign
 */
export interface ConversionResult {
  campaign_id: string;
  campaign_name: string;
  daily_leads: number;
  daily_conversions: number;
  daily_conversion_rate: number;
  total_amount_raised: number;
  total_services_count: number;
  service_details: Array<{
    user_id: string;
    total_amount_raised: number;
    total_services_count: number;
  }>;
}
