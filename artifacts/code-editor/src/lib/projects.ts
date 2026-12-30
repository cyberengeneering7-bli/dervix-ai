// Projects live in Firestore at users/{uid}/projects/{projectId}.
// Each user can only touch their own folder (see firestore.rules).
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Timestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { EditorFile } from "@/lib/files";

export interface ProjectSummary {
  id: string;
  name: string;
  fileCount: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  files: EditorFile[];
}

function uid(): string {
  const id = auth.currentUser?.uid;
  if (!id) throw new Error("Not signed in");
  return id;
}

function projectsCol() {
  return collection(db, "users", uid(), "projects");
}

function iso(value: unknown): string {
  const ts = value as Timestamp | null | undefined;
  return ts && typeof ts.toDate === "function" ? ts.toDate().toISOString() : new Date().toISOString();
}

function toSummary(id: string, data: DocumentData): ProjectSummary {
  return {
    id,
    name: String(data.name ?? "Untitled"),
    fileCount: Array.isArray(data.files) ? data.files : [],
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

export async function listProjects(max = 50): Promise<ProjectSummary[]> {
  const snap = await getDocs(query(projectsCol(), orderBy("updatedAt", "desc"), limit(max)));
  return snap.docs.map((d) => toSummary(d.id, d.data()));
}

export async function getProject(projectId: string): Promise<Project | null> {
  const snap = await getDoc(doc(db, "users", uid(), "projects", projectId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return { id: snap.id, name: String(data.name ?? "Untitled"), files: (data.files ?? []) as EditorFile[] };
}

export async function createProject(name: string, files: EditorFile[]): Promise<Project> {
  const ref = await addDoc(projectsCol(), {
    name,
    files,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, name, files };
}

export async function updateProject(
  projectId: string,
  updates: Partial<{ name: string; files: EditorFile[] }>,
): Promise<void> {
  await updateDoc(doc(db, "users", uid(), "projects", projectId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteProject(projectId: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid(), "projects", projectId));
}
