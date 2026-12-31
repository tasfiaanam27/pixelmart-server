import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import { fromNodeHeaders } from "better-auth/node";

import SellerApplication from "../models/SellerApplication.js";
import { authenticate, authorize } from "../middleware/authMiddleware.js";
import { auth } from "../lib/auth.js";

export const sellerApplicationRoutes = Router();

// BUYER: Submit a Seller application
sellerApplicationRoutes.post(
  "/seller-applications",
  authenticate,
  authorize("buyer"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const {
        storeName,
        storeDescription,
        productCategory,
        portfolioUrl,
      } = req.body;

      if (
        typeof storeName !== "string" ||
        typeof storeDescription !== "string" ||
        typeof productCategory !== "string" ||
        !storeName.trim() ||
        !storeDescription.trim() ||
        !productCategory.trim()
      ) {
        res.status(400).json({
          success: false,
          message:
            "Store name, store description, and product category are required.",
        });
        return;
      }

      const existingApplication = await SellerApplication.findOne({
        userId: req.user!.id,
        status: "pending",
      });

      if (existingApplication) {
        res.status(409).json({
          success: false,
          message: "You already have a pending Seller application.",
        });
        return;
      }

      const application = await SellerApplication.create({
        userId: req.user!.id,
        storeName: storeName.trim(),
        storeDescription: storeDescription.trim(),
        productCategory: productCategory.trim(),
        portfolioUrl:
          typeof portfolioUrl === "string"
            ? portfolioUrl.trim() || undefined
            : undefined,
        status: "pending",
      });

      res.status(201).json({
        success: true,
        message: "Seller application submitted successfully.",
        application,
      });
    } catch (error) {
      console.error("Submit Seller application error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to submit Seller application.",
      });
    }
  }
);

// LOGGED-IN USER: Check their own latest application status
sellerApplicationRoutes.get(
  "/seller-applications/my",
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const application = await SellerApplication.findOne({
        userId: req.user!.id,
      }).sort({ createdAt: -1 });

      res.status(200).json({
        success: true,
        application: application || null,
      });
    } catch (error) {
      console.error("Get Seller application status error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve application status.",
      });
    }
  }
);

// ADMIN: View all Seller applications
sellerApplicationRoutes.get(
  "/admin/seller-applications",
  authenticate,
  authorize("admin"),
  async (_req: Request, res: Response): Promise<void> => {
    try {
      const applications = await SellerApplication.find()
        .sort({ createdAt: -1 })
        .lean();

      res.status(200).json({
        success: true,
        count: applications.length,
        applications,
      });
    } catch (error) {
      console.error("Get Seller applications error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve Seller applications.",
      });
    }
  }
);

// ADMIN: Approve or reject a Seller application
sellerApplicationRoutes.patch(
  "/admin/seller-applications/:id",
  authenticate,
  authorize("admin"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id);
      const { status, adminNote } = req.body;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        res.status(400).json({
          success: false,
          message: "Invalid application ID.",
        });
        return;
      }

      if (status !== "approved" && status !== "rejected") {
        res.status(400).json({
          success: false,
          message: "Status must be approved or rejected.",
        });
        return;
      }

      const application = await SellerApplication.findById(id);

      if (!application) {
        res.status(404).json({
          success: false,
          message: "Seller application not found.",
        });
        return;
      }

      if (application.status !== "pending") {
        res.status(409).json({
          success: false,
          message: "This application has already been reviewed.",
        });
        return;
      }

      // Only an authenticated Admin can change the applicant's role.
      if (status === "approved") {
        await auth.api.setRole({
          headers: fromNodeHeaders(req.headers),
          body: {
            userId: application.userId,
            role: "seller",
          },
        });
      }

      application.status = status;
      application.adminNote =
        typeof adminNote === "string"
          ? adminNote.trim() || undefined
          : undefined;
      application.reviewedBy = req.user!.id;
      application.reviewedAt = new Date();

      await application.save();

      res.status(200).json({
        success: true,
        message:
          status === "approved"
            ? "Application approved. User role changed to Seller."
            : "Seller application rejected.",
        application,
      });
    } catch (error) {
      console.error("Review Seller application error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to review Seller application.",
      });
    }
  }
);
