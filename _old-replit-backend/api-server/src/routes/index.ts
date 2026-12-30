import { Router, type IRouter } from "express";
import healthRouter from "./health";
import aiRouter from "./ai";
import authRouter from "./auth";
import projectsRouter from "./projects";
import pwaRouter from "./pwa";
import usageRouter from "./usage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(aiRouter);
router.use(projectsRouter);
router.use(pwaRouter);
router.use(usageRouter);

export default router;
