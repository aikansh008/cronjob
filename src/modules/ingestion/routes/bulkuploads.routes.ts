import express from "express";
import { processBulkUpload } from "../controllers/upload.controller";
import { upload } from "../../../config/multer";

const router = express.Router();

// Route for bulk upload with multer middleware
router.post("/bulk-upload", upload.single("file"), processBulkUpload);

export default router;
