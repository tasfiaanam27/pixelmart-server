import { Router } from "express";
import { getSellerDashboardOverview } from "./sellerDashboardController.js";
import {
  getSellerSales,
  getSellerEarnings,
} from "./sellerFinanceController.js";
import { getSellerReviews } from "./sellerReviewsController.js";
import {
  getSellerProfile,
  updateSellerProfile,
} from "./sellerProfileController.js";
import {
  authenticate,
  authorize,
} from "../../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("seller"));

router.get("/overview", getSellerDashboardOverview);
router.get("/sales", getSellerSales);
router.get("/earnings", getSellerEarnings);
router.get("/reviews", getSellerReviews);
router.get("/profile", getSellerProfile);
router.patch("/profile", updateSellerProfile);

export const sellerDashboardRoutes = router;