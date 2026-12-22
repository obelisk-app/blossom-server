import type { NostrProvider } from "./types.ts";
import { createLimiter } from "./scheduler.ts";

export const MAX_X_TAGS_PER_EVENT = 60;

export async function getNostrProvider(
  signal: AbortSignal,
): Promise<NostrProvider> {
  const path = "/signer.js?v=2";
  const sdk = await import(path);
  const signer = await sdk.connect(24242, signal);
  if (signal.aborted) {
    await sdk.disconnect(signer);
    signal.throwIfAborted();
  }
  signal.addEventListener("abort", () => void sdk.disconnect(signer), {
    once: true,
  });
  return signer;
}

// Shared across both panels so an extension never receives overlapping prompts.
const signSerially = createLimiter(1);

/** Reuse a batch token, refreshing only when queued work outlives its lifetime. */
export function batchAuthorization(
  signer: NostrProvider,
  hashes: string[],
  verb: string,
  content: string,
  signal?: AbortSignal,
): () => Promise<string> {
  let header: string | undefined;
  let refreshAt = 0;
  let signing: Promise<string> | undefined;
  let refused = false;
  return () => {
    signal?.throwIfAborted();
    if (refused) {
      return Promise.reject(
        new DOMException("Signature refused", "AbortError"),
      );
    }
    if (header && Date.now() < refreshAt) return Promise.resolve(header);
    if (!signing) {
      signing = signSerially(async () => {
        const started = Date.now();
        signal?.throwIfAborted();
        const { promise: aborted, reject } = Promise.withResolvers<never>();
        const cancel = () => reject(signal?.reason);
        signal?.addEventListener("abort", cancel, { once: true });
        try {
          header = await Promise.race([
            aborted,
            signBatch(signer, [...new Set(hashes)], verb, content),
          ]);
        } catch (error) {
          // A declined refresh must not prompt again for every queued file.
          refused = true;
          throw error;
        } finally {
          signal?.removeEventListener("abort", cancel);
        }
        refreshAt = started + 240_000;
        return header;
      }).finally(() => signing = undefined);
    }
    return signing;
  };
}

/** Build a BUD-11 kind 24242 auth event covering a batch of hashes. */
export async function signBatch(
  signer: NostrProvider,
  hashes: string[],
  authVerb: string,
  content: string,
): Promise<string> {
  const expiration = Math.floor(Date.now() / 1000) + 300;
  const authEvent = await signer.signEvent({
    kind: 24242,
    content,
    created_at: Math.floor(Date.now() / 1000),
    tags: [["t", authVerb], ...hashes.map((h) => ["x", h]), [
      "expiration",
      String(expiration),
    ]],
  });
  return "Nostr " + btoa(JSON.stringify(authEvent));
}
