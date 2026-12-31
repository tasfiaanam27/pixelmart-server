import { Router } from "express";
import {
  createCheckoutSession,
  getMyOrders,
  getOrderById,
} from "../controllers/orderController.js";
import { authenticate, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.post(
  "/checkout",
  authenticate,
  authorize("buyer"),
  createCheckoutSession
);

router.get(
  "/my",
  authenticate,
  authorize("buyer"),
  getMyOrders
);

router.get(
  "/:id",
  authenticate,
  authorize("buyer"),
  getOrderById
);

export const orderRoutes = router;
