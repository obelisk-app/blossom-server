import { z } from "zod";
import { nip19 } from "nostr-tools";
import { join } from "@std/path";
import type { Config } from "../config/schema.ts";
import { parseDuration } from "../prune/rules.ts";
import { parsePubkeysFile } from "../config/pubkeys-file.ts";

const key = z.string().trim().transform((s, ctx) => {
  if (/^[0-9a-f]{64}$/i.test(s)) return s.toLowerCase();
  try {
    const k = nip19.decode(s);
    if (k.type === "npub") return k.data;
  } catch { /* invalid npub */ }
  ctx.addIssue({ code: "custom", message: "Invalid public key" });
  return z.NEVER;
});
const list = z.array(key).max(500).transform((keys) => [...new Set(keys)]);
const days = z.number().int().min(1).max(3650);
const retention = z.object({
  enabled: z.boolean(),
  tier1: days,
  tier2: days,
  ownerless: z.boolean(),
  minutes: z.number().int().min(5).max(1440),
}).strict().refine((v) => v.tier1 >= v.tier2);
export const PolicySchema = z.object({
  referenceAccounts: list.refine((v) => v.length > 0 && v.length <= 32),
  manualAllow: list,
  blocked: list,
  maxHops: z.number().int().min(1).max(3),
  retention,
}).strict().refine((v) =>
  ![...v.referenceAccounts, ...v.manualAllow].some((k) => v.blocked.includes(k))
);
export type Policy = z.infer<typeof PolicySchema>;

export function policyStore(config: Config) {
  const dir = config.operator!.stateDir;
  const path = join(dir, "config.json");
  const rules = config.storage.rules;
  if (
    !config.storage.sandboxBlobs || config.dashboard.enabled ||
    rules.length !== 2 ||
    rules.some((r, i) =>
      r.type !== "*" || r.pubkeys?.length || r.nip05Domains?.length ||
      r.enabled === false || r.basis === "uploaded" ||
      r.pubkeysFile !== join(dir, "wot", `tier${i + 1}.txt`)
    )
  ) {
    throw Error(
      "Operator panel requires sandboxing and two dedicated tier files",
    );
  }
  function read() {
    const raw = Deno.readTextFileSync(path);
    const file = JSON.parse(raw);
    const { referenceAccounts, manualAllow, blocked, maxHops } = file;
    const policy = PolicySchema.parse({
      referenceAccounts,
      manualAllow,
      blocked,
      maxHops,
      retention: file.retention ?? {
        enabled: true,
        tier1: parseDuration(rules[0].expiration) / 86400,
        tier2: parseDuration(rules[1].expiration) / 86400,
        ownerless: config.storage.removeWhenNoOwners,
        minutes: config.prune.intervalMs / 60000,
      },
    });
    return { raw, policy };
  }
  function status() {
    const tiers = rules.map((r) =>
      parsePubkeysFile(Deno.readTextFileSync(r.pubkeysFile!)).size
    );
    const graph = JSON.parse(
      Deno.readTextFileSync(join(dir, "wot-graph.json")),
    );
    return {
      tiers,
      builtAt: graph.builtAt,
      truncated: graph.truncated,
      contacts: graph.contactListsFetched,
    };
  }
  function save(expected: string, policy: Policy) {
    const tmp = path + "." + crypto.randomUUID();
    const backup = join(dir, "operator-backups");
    Deno.mkdirSync(backup, { recursive: true, mode: 0o700 });
    Deno.writeTextFileSync(
      join(backup, `${Date.now()}-${crypto.randomUUID()}.json`),
      expected,
      { mode: 0o600, createNew: true },
    );
    Deno.writeTextFileSync(
      tmp,
      JSON.stringify({ ...JSON.parse(expected), ...policy }, null, 2) + "\n",
      { mode: 0o600, createNew: true },
    );
    try {
      if (Deno.readTextFileSync(path) !== expected) {
        throw Error("Policy changed");
      }
      Deno.renameSync(tmp, path);
    } catch (err) {
      Deno.removeSync(tmp);
      throw err;
    }
  }
  return { read, save, status };
}
export function pruneOptions(config: Config, policy?: Policy) {
  const r = policy?.retention;
  if (!r) {
    return {
      enabled: true,
      rules: config.storage.rules,
      ownerless: config.storage.removeWhenNoOwners,
      interval: config.prune.intervalMs,
    };
  }
  return {
    enabled: r.enabled,
    rules: config.storage.rules.map((rule, i) => ({
      ...rule,
      expiration: `${i === 0 ? r.tier1 : r.tier2} days`,
    })),
    ownerless: r.ownerless,
    interval: r.minutes * 60000,
  };
}
