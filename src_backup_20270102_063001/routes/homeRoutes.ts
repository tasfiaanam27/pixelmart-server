import { Router } from "express";
import { getHomepageData } from "../controllers/homeController.js";

const router = Router();

router.get("/", getHomepageData);

export const homeRoutes = router;