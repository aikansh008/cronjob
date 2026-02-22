import { Request, Response } from "express";
import { processFileData } from "../../../services/bulk_upload/fileprocessing.service";
import { aggregateCampaignData } from "../../../services/bulk_upload/campaign.service";

/**
 * Process bulk upload of campaign data
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
export const processBulkUpload = async (req: Request, res: Response) => {
  try {
    const file = (req as any).file;
    
    if (!file) {
      return res.status(400).json({
        success: false,
        message: "No file uploaded",
      });
    }

    // Process the file data
    const { processedData, campaignMap, unprocessedCount }: any =
      await processFileData(file.path);

    // Aggregate campaign data
    const updatedCampaignIds = await aggregateCampaignData(campaignMap);

    return res.status(200).json({
      success: true,
      message: `Successfully processed ${processedData.length} records. Skipped ${unprocessedCount} duplicate records.`,
      data: {
        processedCount: processedData.length,
        unprocessedCount: unprocessedCount,
        processedCampaigns: updatedCampaignIds,
      },
    });
  } catch (error: any) {
    console.error("Error processing bulk upload:", error);
    return res.status(500).json({
      success: false,
      message: "Error processing file",
      error: error.message,
    });
  }
};
