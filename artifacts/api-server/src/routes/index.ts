import { Router, type IRouter } from "express";
import healthRouter from "./health";
import candidatesRouter from "./candidates";
import intelRouter from "./intel";
import outcomesRouter from "./outcomes";
import githubSearchRouter from "./github-search";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/candidates", candidatesRouter);
router.use("/intel", intelRouter);
router.use("/outcomes", outcomesRouter);
router.use("/github-search", githubSearchRouter);

export default router;
