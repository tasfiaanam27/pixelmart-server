import { Router } from "express";
import { getPublicSellerProfile } from "./sellerProfileController.js";

const router = Router();

router.get("/:sellerId", getPublicSellerProfile);

export const sellerProfileRoutes = router;