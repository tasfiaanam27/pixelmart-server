
import { Router } from "express";
import {
  getProductReviews,
  createProductReview,
} from "../controllers/reviewController.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/:productId", getProductReviews);
router.post("/:productId", authenticate, createProductReview);

export const reviewRoutes = router;
