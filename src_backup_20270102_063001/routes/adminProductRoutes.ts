import { Router } from "express";

import {
  getAdminProducts,
  getAdminProductDetails,
  approveAdminProduct,
  rejectAdminProduct,
  archiveAdminProduct,
  deleteAdminProduct,
} from "../controllers/adminProductController.js";

import {
  authenticate,
  authorize,
} from "../middleware/authMiddleware.js";

const router = Router();

// Only authenticated Admin users can access these routes.
router.use(authenticate, authorize("admin"));

// Get all products with search and filters.
router.get("/", getAdminProducts);

// Get one product's details.
router.get("/:id", getAdminProductDetails);

// Approve a pending product.
router.patch("/:id/approve", approveAdminProduct);

// Reject a product (requires a rejection reason).
router.patch("/:id/reject", rejectAdminProduct);

// Archive a product.
router.patch("/:id/archive", archiveAdminProduct);

// Permanently delete a product.
router.delete("/:id", deleteAdminProduct);

export const adminProductRoutes = router;
