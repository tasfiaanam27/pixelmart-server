import { Router } from "express";
import { login, register } from "../controllers/authController";
import {
  AuthRequest,
  protect,
} from "../middleware/authMiddleware";

const router = Router();

router.post("/register", register);
router.post("/login", login);

router.get("/me", protect, (req, res) => {
  const authReq = req as AuthRequest;

  res.json({
    success: true,
    user: authReq.user,
  });
});

export default router;