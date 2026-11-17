import { storage } from "@/src/utils/storage";

// Saved deck builds live on this device only.
export type SavedBuild = {
  id: string;
  customer: string;
  savedAt: string; // ISO
  summary: string;
  params: Record<string, string>;
};

const KEY = "saved_builds";

export async function listBuilds(): Promise<SavedBuild[]> {
  const raw = await storage.getItem(KEY, "[]");
  try {
    return JSON.parse(String(raw)) as SavedBuild[];
  } catch {
    return [];
  }
}

async function write(builds: SavedBuild[]) {
  return storage.setItem(KEY, JSON.stringify(builds));
}

export async function saveBuild(b: Omit<SavedBuild, "id" | "savedAt">, id?: string): Promise<SavedBuild> {
  const builds = await listBuilds();
  const build: SavedBuild = { ...b, id: id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, savedAt: new Date().toISOString() };
  const rest = builds.filter((x) => x.id !== build.id);
  if (!(await write([build, ...rest]))) throw new Error("save failed");
  return build;
}

export async function deleteBuild(id: string) {
  const builds = await listBuilds();
  await write(builds.filter((x) => x.id !== id));
}
