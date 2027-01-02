import { Router } from "express";
import {
  getAdminReviews,
  hideAdminReview,
} from "../controllers/adminReviewController.js";
import { authenticate, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get("/", getAdminReviews);
router.patch("/:id/hide", hideAdminReview);

export const adminReviewRoutes = router;