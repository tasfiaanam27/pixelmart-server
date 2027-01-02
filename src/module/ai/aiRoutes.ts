import { Router } from "express";
import { getAiRecommendationsController } from "./aiController.js";

const router = Router();

router.post("/recommendations", getAiRecommendationsController);

export const aiRoutes = router;