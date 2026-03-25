import { Router, type IRouter } from "express";
import healthRouter from "./health";
import candidatesRouter from "./candidates";
import intelRouter from "./intel";
import outcomesRouter from "./outcomes";
import githubSearchRouter from "./github-search";
import outreachRouter from "./outreach";
import roleTemplatesRouter from "./role-templates";
import jobsRouter from "./jobs";
import opportunitiesRouter from "./opportunities";
import clustersRouter from "./clusters";
import knowledgeRouter from "./knowledge";
import decisionFeedRouter from "./decision-feed";
import multiSourceSearchRouter from "./multi-source-search";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/candidates", candidatesRouter);
router.use("/intel", intelRouter);
router.use("/outcomes", outcomesRouter);
router.use("/github-search", githubSearchRouter);
router.use("/outreach", outreachRouter);
router.use("/role-templates", roleTemplatesRouter);
router.use("/jobs", jobsRouter);
router.use(opportunitiesRouter);
router.use("/clusters", clustersRouter);
router.use("/knowledge", knowledgeRouter);
router.use("/intel", decisionFeedRouter);
router.use("/multi-source", multiSourceSearchRouter);

export default router;
