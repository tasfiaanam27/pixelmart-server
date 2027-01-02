import { Router } from "express";
import {
  getMySellerProducts,
  getMySellerProductById,
  deleteMySellerProduct,
} from "../controllers/sellerProductsController.js";
import { updateMySellerProduct } from "../controllers/updateSellerProductController.js";
import {
  authenticate,
  authorize,
} from "../middleware/authMiddleware.js";
import { uploadProductFiles } from "../middleware/productUpload.js";

const router = Router();

router.use(authenticate, authorize("seller"));

router.get("/", getMySellerProducts);
router.get("/:id", getMySellerProductById);

router.patch("/:id", uploadProductFiles, updateMySellerProduct);

router.delete("/:id", deleteMySellerProduct);

export const sellerProductsRoutes = router;