const CampaignServingStatusMap: Record<number, string> = {
  0: "unspecified",
  1: "unknown",
  2: "active",
  3: "paused",
  4: "removed",
};

const AdvertisingChannelTypeMap: Record<number, string> = {
  0: "unspecified",
  1: "unknown",
  2: "search",
  3: "display",
  4: "shopping",
  5: "hotel",
  6: "video",
  7: "multi_channel",
  8: "local",
  9: "smart",
  10: "performance_max",
  11: "local_services",
  13: "travel",
  14: "demand_gen",
};
export { CampaignServingStatusMap, AdvertisingChannelTypeMap };
