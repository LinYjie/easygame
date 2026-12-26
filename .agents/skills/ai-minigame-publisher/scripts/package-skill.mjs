#!/usr/bin/env node
/**
 * Package ai-minigame-publisher into a clean, shareable skill archive (.zip)
 * so anyone can extract and run install-global.ps1 / install-global.sh.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createZipFromDir } from "./publish.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, "..");
const WORKSPACE_ROOT = path.resolve(SKILL_ROOT, "..", "..", "..");
const OUT_ZIP = path.join(WORKSPACE_ROOT, "dist", "ai-minigame-publisher-skill.zip");

const info = createZipFromDir(SKILL_ROOT, OUT_ZIP, { prefixDir: "ai-minigame-publisher" });
console.log(JSON.stringify({ ok: true, ...info }, null, 2));
