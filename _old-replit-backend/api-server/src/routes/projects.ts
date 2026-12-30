import { Router, type IRouter, type Request, type Response } from "express";
import { db, projectsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

const router: IRouter = Router();

const ProjectFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  language: z.string(),
});

const CreateProjectBody = z.object({
  name: z.string().min(1).max(100),
  files: z.array(ProjectFileSchema),
});

const UpdateProjectBody = z.object({
  name: z.string().min(1).max(100).optional(),
  files: z.array(ProjectFileSchema).optional(),
});

router.get("/projects", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const projects = await db
    .select({
      id: projectsTable.id,
      name: projectsTable.name,
      fileCount: projectsTable.files,
      createdAt: projectsTable.createdAt,
      updatedAt: projectsTable.updatedAt,
    })
    .from(projectsTable)
    .where(eq(projectsTable.userId, req.user.id));
  res.json({ projects });
});

router.post("/projects", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const [project] = await db
    .insert(projectsTable)
    .values({ userId: req.user.id, name: parsed.data.name, files: parsed.data.files })
    .returning();
  res.json({ project });
});

router.get("/projects/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const projectId = typeof req.params.id === "string" ? req.params.id : req.params.id[0];
  const [project] = await db
    .select()
    .from(projectsTable)
    .where(and(eq(projectsTable.id, projectId), eq(projectsTable.userId, req.user.id)));
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ project });
});

router.put("/projects/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = UpdateProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const projectId = typeof req.params.id === "string" ? req.params.id : req.params.id[0];
  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.files !== undefined) updates.files = parsed.data.files;

  const [project] = await db
    .update(projectsTable)
    .set(updates)
    .where(and(eq(projectsTable.id, projectId), eq(projectsTable.userId, req.user.id)))
    .returning();
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ project });
});

router.delete("/projects/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const projectId = typeof req.params.id === "string" ? req.params.id : req.params.id[0];
  await db
    .delete(projectsTable)
    .where(and(eq(projectsTable.id, projectId), eq(projectsTable.userId, req.user.id)));
  res.json({ success: true });
});

export default router;
