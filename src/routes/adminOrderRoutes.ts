import { Router } from "express";
import {
  getAdminOrders,
  getAdminOrderDetails,
} from "../controllers/adminOrderController.js";
import { authenticate, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get("/", getAdminOrders);
router.get("/:id", getAdminOrderDetails);

export const adminOrderRoutes = router;