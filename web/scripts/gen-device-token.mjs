#!/usr/bin/env node
// Generates a device token for the frame and the SQL to register its hash.
// The token goes only to the frame (URL fragment / Android app); the database stores the hash.
//   npm run device-token -- "Ishu's frame"
import { createHash, randomBytes } from "node:crypto";

const name = process.argv[2] ?? "Ishu's frame";
const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token, "utf8").digest("hex");
const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://YOUR-DOMAIN").replace(/\/$/, "");
const sqlName = name.replace(/'/g, "''");

console.log(`
DEVICE TOKEN (keep secret; shown once):
  ${token}

SHA-256 hash (safe to store):
  ${hash}

1) Register it — paste in Supabase → SQL Editor:
  insert into public.devices (name, token_hash) values ('${sqlName}', '${hash}');

   To rotate later: update public.devices set token_hash = '<new hash>' where name = '${sqlName}';

2) Test it:
  curl -s -H "Authorization: Bearer ${token}" ${site}/api/frame/state

3) Frame URL for the phone (Phase 2):
  ${site}/frame#token=${token}
`);
