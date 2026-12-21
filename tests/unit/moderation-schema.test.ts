import { assert, assertEquals } from "@std/assert";
import { npubEncode } from "nostr-tools/nip19";
import { BAN_CATEGORIES, normalizePubkey, PubkeyInputSchema } from "../../src/policy/moderation-schema.ts";
import { REPORT_TYPES } from "../../src/db/reports.ts";

// Fixed public test vector whose npub already ends in q.
const PUBKEY = "0e527ea9cc23c2606b9b4280b972f353342d0135d5943cf0735844f504e59797";

Deno.test("ban categories match NIP-56 report types", () => {
  assertEquals([...BAN_CATEGORIES], [...REPORT_TYPES]);
});

Deno.test("normalizePubkey accepts hex and npub", () => {
  assertEquals(normalizePubkey(PUBKEY.toUpperCase()), PUBKEY);
  assertEquals(normalizePubkey(npubEncode(PUBKEY)), PUBKEY);
  assertEquals(normalizePubkey(npubEncode(PUBKEY).toUpperCase()), PUBKEY);
  const npub = npubEncode(PUBKEY);
  assertEquals(normalizePubkey(npub.slice(0, -1) + (npub.endsWith("q") ? "p" : "q")), null); // always change the checksum
  assertEquals(normalizePubkey("npub1abc"), null);
  assertEquals(normalizePubkey("xyz"), null);
});

Deno.test("PubkeyInputSchema stores an npub as hex and rejects invalid keys", () => {
  assertEquals(PubkeyInputSchema.parse(npubEncode(PUBKEY)), PUBKEY);
  assert(!PubkeyInputSchema.safeParse("npub1bogus").success);
});
