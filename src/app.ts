import cors from "cors";
import express from "express";
import path from "path";

import cronRoutes from "./modules/ingestion/routes/cron.routes";
import usersRoutes from "./modules/ingestion/routes/conversion.routes";
import campaignsRoutes from "./modules/ingestion/routes/campaigns.routes";
import bulkUploadRoutes from "./modules/ingestion/routes/bulkuploads.routes";
import { errorMiddleware } from "./middlewares/error.middleware";

const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "https://iqol-crm.web.app",
  "https://iqol-crm-develop.web.app",
  "https://crm-vault-testing.web.app",
];

// CORS to block all the unwanted origin to access our backend server
app.use(cors({ origin: allowedOrigins, credentials: true }));

// Body parsers
app.use(express.json());

// Serve static files from root directory
app.use(express.static(path.join(__dirname, "..")));

// Health check endpoint for Cloud Run
app.get("/health", (_req, res) => {
  res.status(200).json({ 
    status: "healthy",
    timestamp: new Date().toISOString(),
    service: "vault-marketing-dashboard"
  });
});

// Users APIs
app.use("/api/users", usersRoutes);

// Campaigns APIs
app.use("/api/campaigns", campaignsRoutes);

// Bulk Upload APIs
app.use("/api/upload", bulkUploadRoutes);

// Cron APIs
app.use("/api/cron", cronRoutes);

// internal cron triggers (Cloud Scheduler)
app.use("/internal/cron", cronRoutes);
app.use(errorMiddleware);

export default app;
