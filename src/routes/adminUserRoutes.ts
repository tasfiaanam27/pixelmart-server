import { Router } from "express";
import {
  getAdminUsers,
  getAdminUserDetails,
  changeAdminUserRole,
  blockAdminUser,
  unblockAdminUser,
} from "../controllers/adminUserController.js";
import {
  authenticate,
  authorize,
} from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate, authorize("admin"));

router.get("/", getAdminUsers);
router.get("/:id", getAdminUserDetails);
router.patch("/:id/role", changeAdminUserRole);
router.post("/:id/block", blockAdminUser);
router.post("/:id/unblock", unblockAdminUser);

export const adminUserRoutes = router;