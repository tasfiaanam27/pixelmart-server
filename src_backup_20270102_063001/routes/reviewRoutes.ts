import { Router } from "express";
import {
  getProductReviews,
  createProductReview,
  getMyReviews,
  updateMyReview,
  deleteMyReview,
} from "../controllers/reviewController.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = Router();

// Keep /my before /:productId so it is not treated as a product ID.
router.get("/my", authenticate, getMyReviews);

router.get("/:productId", getProductReviews);
router.post("/:productId", authenticate, createProductReview);

router.patch("/:reviewId", authenticate, updateMyReview);
router.delete("/:reviewId", authenticate, deleteMyReview);

export const reviewRoutes = router;
