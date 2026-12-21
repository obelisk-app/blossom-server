import type { Copy } from "../messages.ts";
import {
  blobExists,
  HttpError,
  mirrorPut,
  preflightUpload,
  xhrUpload,
} from "./api.ts";
import {
  batchAuthorization,
  getNostrProvider,
  MAX_X_TAGS_PER_EVENT,
} from "./auth.ts";
import { authorizationBatches, createLimiter } from "./scheduler.ts";
import { createClientId, parseBlossomRef, sha256Hex } from "./helpers.ts";
import type { MirrorItem, NostrProvider, UploadFile } from "./types.ts";

export type Item = MirrorItem | UploadFile;
type Job = { item: Item; hashes: string[] };
export interface Settings {
  upload: boolean;
  mirror: boolean;
  media: boolean;
  optimizeByDefault: boolean;
  limit: number;
  mediaLimit: number;
  auth: boolean;
  mediaAuth: boolean;
  mirrorAuth: boolean;
}
export function review(input: string): MirrorItem[] | null {
  const seen = new Set<string>();
  const items: MirrorItem[] = [];
  for (
    const line of input.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
  ) {
    const ref = parseBlossomRef(line);
    if (
      !ref || ref.allHashes.length > MAX_X_TAGS_PER_EVENT ||
      !URL.canParse(ref.mirrorUrl)
    ) return null;
    const url = new URL(ref.mirrorUrl);
    if (
      !["https:", "http:"].includes(url.protocol) || url.username ||
      url.password
    ) return null;
    if (!seen.has(ref.sha256)) {
      items.push({
        ...ref,
        status: "pending",
        id: createClientId(),
      });
    }
    seen.add(ref.sha256);
  }
  return items.length ? items : null;
}
export function requiresAuth(item: Item, s: Settings) {
  return "file" in item ? (item.optimize ? s.mediaAuth : s.auth) : s.mirrorAuth;
}
export async function run(
  items: Item[],
  settings: Settings,
  parallel: number,
  t: Copy,
  paint: () => void,
  signal: AbortSignal,
) {
  const jobs: Job[] = [];
  const schedule = createLimiter(parallel);
  let provider: NostrProvider | undefined;
  for (const item of items) {
    if (!("file" in item)) {
      jobs.push({ item, hashes: item.allHashes });
      continue;
    }
    if (
      item.file.size > (item.optimize ? settings.mediaLimit : settings.limit)
    ) {
      item.status = "error";
      item.error = t.large;
      paint();
      continue;
    }
    item.status = "hashing";
    paint();
    try {
      jobs.push({ item, hashes: [await sha256Hex(item.file)] });
    } catch {
      item.status = "error";
      item.error = t.failed;
      paint();
    }
  }
  for (const mode of ["upload", "media", "mirror"]) {
    const selected = jobs.filter(({ item }) =>
      ("file" in item ? item.optimize ? "media" : "upload" : "mirror") === mode
    );
    for (
      const batch of authorizationBatches(
        selected,
        (job) => job.hashes,
        MAX_X_TAGS_PER_EVENT,
      )
    ) {
      let authorize: (() => Promise<string>) | undefined;
      let refused = false;
      if (requiresAuth(batch[0].item, settings)) {
        for (const { item } of batch) item.status = "signing";
        paint();
        try {
          signal.throwIfAborted();
          provider ??= await getNostrProvider(signal);
          signal.throwIfAborted();
          const getHeader = batchAuthorization(
            provider,
            [...new Set(batch.flatMap((j) => j.hashes))],
            mode === "media" ? "media" : "upload",
            mode === "media"
              ? "Optimize media"
              : mode === "mirror"
              ? "Mirror blobs"
              : "Upload files",
            signal,
          );
          await getHeader();
          authorize = async () => {
            try {
              return await getHeader();
            } catch (err) {
              refused = true;
              throw err;
            }
          };
          signal.throwIfAborted();
        } catch {
          for (const { item } of jobs) {
            if (item.status === "signing") {
              item.status = "error";
              item.error = provider ? t.rejected : t.noSigner;
            } else if (item.status === "hashing") item.status = "pending";
          }
          paint();
          return;
        }
      }
      for (const { item } of batch) item.status = "queued";
      paint();
      await Promise.all(
        batch.map((job) => schedule(() => transfer(job, authorize, t, paint))),
      );
      if (refused) {
        for (const { item } of jobs) {
          if (item.status === "hashing") item.status = "pending";
        }
        paint();
        return;
      }
    }
  }
}
async function transfer(
  { item, hashes }: Job,
  authorize: (() => Promise<string>) | undefined,
  t: Copy,
  paint: () => void,
) {
  for (let attempt = 0;; attempt++) {
    try {
      let result;
      let auth: string | undefined;
      if (authorize) {
        item.status = "signing";
        paint();
        try {
          auth = await authorize();
        } catch {
          item.status = "error";
          item.error = t.rejected;
          paint();
          return;
        }
      }
      if ("file" in item) {
        item.status = "checking";
        paint();
        const endpoint = item.optimize ? "/media" : "/upload";
        const type = item.file.type || "application/octet-stream";
        if (!item.optimize && await blobExists(hashes[0])) {
          item.result = {
            url: `${location.origin}/${hashes[0]}`,
            type,
            size: item.file.size,
            sha256: hashes[0],
          };
          item.status = "exists";
          paint();
          return;
        }
        const check = await preflightUpload(
          endpoint,
          hashes[0],
          type,
          item.file.size,
          auth,
        );
        if (check.status !== 200) {
          throw new HttpError(
            check.status,
            check.reason || `${t.failed} (${check.status})`,
          );
        }
        item.status = "uploading";
        item.progress = 0;
        paint();
        const headers: Record<string, string> = {
          "Content-Type": type,
          "X-SHA-256": hashes[0],
        };
        if (auth) headers.Authorization = auth;
        result = await xhrUpload(endpoint, item.file, headers, (p) => {
          item.progress = p;
          paint();
        });
      } else {
        item.status = "mirroring";
        paint();
        result = await mirrorPut(item.mirrorUrl, auth);
      }
      const { descriptor, status } = result;
      if (!/^https?:$/.test(new URL(descriptor.url).protocol)) {
        throw new Error();
      }
      item.result = descriptor;
      item.status = status === 200 ? "exists" : "done";
      paint();
      return;
    } catch (err) {
      if (
        err instanceof HttpError && [429, 503].includes(err.status) &&
        attempt < 3
      ) {
        item.status = "retrying";
        paint();
        await new Promise((resolve) =>
          setTimeout(resolve, (err.retryAfter ?? 2 ** (attempt + 1)) * 1000)
        );
        continue;
      }
      item.status = "error";
      item.error = err instanceof HttpError ? err.message : t.failed;
      paint();
      return;
    }
  }
}
