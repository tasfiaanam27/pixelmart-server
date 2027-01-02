import type { Request, Response } from "express";
import {
  AiRecommendationError,
  getAiRecommendations,
} from "./aiService.js";

export const getAiRecommendationsController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const query =
      typeof req.body?.query === "string"
        ? req.body.query.trim()
        : "";

    if (!query) {
      res.status(400).json({
        success: false,
        message: "Please describe what kind of digital product you need.",
      });
      return;
    }

    if (query.length < 5) {
      res.status(400).json({
        success: false,
        message: "Please provide a little more detail about what you need.",
      });
      return;
    }

    if (query.length > 500) {
      res.status(400).json({
        success: false,
        message: "Your request must be 500 characters or fewer.",
      });
      return;
    }

    const result = await getAiRecommendations(query);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: unknown) {
    if (error instanceof AiRecommendationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("AI recommendation controller error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to generate recommendations right now.",
    });
  }
};