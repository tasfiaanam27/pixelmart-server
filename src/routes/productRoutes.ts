import { Router } from "express";
import {
  getProducts,
  getProductById,
} from "../controllers/productController.js";

const router = Router();

// Public approved-product listing, search, filters and sorting.
router.get("/", getProducts);

// Public approved-product details.
router.get("/:id", getProductById);

export const productRoutes = router;