import { Router } from "express";
import {
  getMyProfile,
  updateMyProfile,
} from "../controllers/profileController.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", authenticate, getMyProfile);
router.patch("/", authenticate, updateMyProfile);

export const profileRoutes = router;
