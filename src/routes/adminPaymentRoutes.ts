import { Router } from "express";
import {
  getAdminPayments,
  getAdminPaymentDetails,
} from "../controllers/adminPaymentController.js";
import { authenticate, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get("/", getAdminPayments);
router.get("/:orderId", getAdminPaymentDetails);

export const adminPaymentRoutes = router;