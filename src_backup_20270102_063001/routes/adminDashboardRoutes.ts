import { Router } from "express";
import { getAdminDashboardOverview } from "../controllers/adminDashboardController.js";
import {
  authenticate,
  authorize,
} from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get("/overview", getAdminDashboardOverview);

export const adminDashboardRoutes = router;