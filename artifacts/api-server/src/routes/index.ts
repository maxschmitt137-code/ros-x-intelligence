import { Router, type IRouter } from "express";
import healthRouter from "./health";
import candidatesRouter from "./candidates";
import intelRouter from "./intel";
import outcomesRouter from "./outcomes";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/candidates", candidatesRouter);
router.use("/intel", intelRouter);
router.use("/outcomes", outcomesRouter);

export default router;
