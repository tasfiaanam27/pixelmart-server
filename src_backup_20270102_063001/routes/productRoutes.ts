import { Router } from "express";

import {
  getProducts,
  getProductById,
  getProductCategories,
  createSellerProduct,
} from "../controllers/productController.js";

import {
  authenticate,
  authorize,
} from "../middleware/authMiddleware.js";

import {
  uploadProductFiles,
} from "../middleware/productUpload.js";

const router = Router();

// Categories must come before /:id.
router.get("/categories", getProductCategories);

// Seller product creation.
router.post(
  "/seller",
  authenticate,
  authorize("seller"),
  uploadProductFiles,
  createSellerProduct
);

// Public approved-product listing.
router.get("/", getProducts);

// Public approved-product details.
router.get("/:id", getProductById);

export const productRoutes = router;
