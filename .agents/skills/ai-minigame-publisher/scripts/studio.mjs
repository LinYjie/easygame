#!/usr/bin/env node
/**
 * Local Visual Studio Server for ai-minigame-publisher (v2.0.0)
 * - Zero external npm dependencies (Node 18+ built-ins only)
 * - Curated 36 OpenGame templates + dynamic 400+ catalog loader & single-template puller
 * - Zero-LLM visual customization (title/summary/theme/cover.webp->cover.png) + 1-click Undo
 * - Optional OpenAI-compatible LLM one-sentence game modification (API key kept strictly local)
 * - Multi-select / Select-All publishing across all 17 platforms via publish.mjs
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import https from "node:https";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, "..");
const PUBLISH_MJS = path.join(__dirname, "publish.mjs");
const FEATURED_PATH = path.join(SKILL_ROOT, "resources", "opengame-featured.json");
const PLATFORMS_PATH = path.join(SKILL_ROOT, "resources", "platforms.json");
const STUDIO_UI_PATH = path.join(SKILL_ROOT, "resources", "studio-ui.html");

const USER_DATA_DIR = path.join(os.homedir(), ".ai-minigame-publisher");
const SETTINGS_PATH = path.join(USER_DATA_DIR, "studio-settings.json");
const CATALOG_CACHE_PATH = path.join(USER_DATA_DIR, "opengame-catalog-cache.json");

const OPENGAME_REPO = "nexu-io/opengame";
const OPENGAME_BRANCH = "main";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

function ensureUserDataDir() {
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
}

function readJsonClean(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

function getGithubProxyPrefix() {
  const p = String(process.env.GITHUB_PROXY || "").trim();
  if (!p) return "";
  return p.endsWith("/") ? p : `${p}/`;
}

function buildRawUrl(relPath) {
  const base = `https://raw.githubusercontent.com/${OPENGAME_REPO}/${OPENGAME_BRANCH}/${relPath}`;
  const proxy = getGithubProxyPrefix();
  return proxy ? `${proxy}${base}` : base;
}

function sanitizeSlug(raw) {
  const s = String(raw || "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,90}$/.test(s) || s.includes("..")) {
    throw new Error("无效的模板或项目名称（仅允许字母、数字、点、横杠与下划线）。");
  }
  return s;
}

function resolveProjectDir(workspaceDir, projectName) {
  const root = path.resolve(workspaceDir);
  if (projectName === "." || projectName === "__root__") return root;
  const safe = sanitizeSlug(projectName);
  const full = path.resolve(root, safe);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error("拒绝访问工作区之外的路径。");
  }
  return full;
}

function maskApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "*".repeat(s.length);
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

export function loadLlmSettings(settingsPath = SETTINGS_PATH) {
  const saved = readJsonClean(settingsPath, {}) || {};
  return {
    enabled: Boolean(saved.enabled),
    baseUrl: String(saved.baseUrl || "https://api.openai.com/v1").trim(),
    model: String(saved.model || "gpt-4o-mini").trim(),
    apiKey: String(saved.apiKey || "").trim()
  };
}

export function getPublicLlmSettings(settingsPath = SETTINGS_PATH) {
  const cfg = loadLlmSettings(settingsPath);
  return {
    enabled: cfg.enabled,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: maskApiKey(cfg.apiKey)
  };
}

export function saveLlmSettings(patch, settingsPath = SETTINGS_PATH) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const prev = loadLlmSettings(settingsPath);
  const next = {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : prev.enabled,
    baseUrl: typeof patch.baseUrl === "string" && patch.baseUrl.trim() ? patch.baseUrl.trim() : prev.baseUrl,
    model: typeof patch.model === "string" && patch.model.trim() ? patch.model.trim() : prev.model,
    apiKey: patch.clearKey
      ? ""
      : (typeof patch.apiKey === "string" && patch.apiKey.trim() ? patch.apiKey.trim() : prev.apiKey)
  };
  fs.writeFileSync(settingsPath, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
  return getPublicLlmSettings(settingsPath);
}

function httpRequest(urlStr, { method = "GET", headers = {}, body = null, timeoutMs = 30000, maxRedirects = 4 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method,
        headers: {
          "User-Agent": "ai-minigame-publisher-studio/2.0",
          ...headers
        },
        timeout: timeoutMs
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          res.resume();
          return httpRequest(nextUrl, { method, headers, body, timeoutMs, maxRedirects: maxRedirects - 1 }).then(resolve, reject);
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          resolve({ statusCode: res.statusCode || 0, headers: res.headers, buffer: buf, text: buf.toString("utf8") });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`请求超时（${timeoutMs}ms）：${urlStr}`)));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function runPublishCli(args, { timeoutMs = 180000 } = {}) {
  const res = spawnSync(process.execPath, [PUBLISH_MJS, ...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    windowsHide: true
  });
  let json = null;
  try {
    json = JSON.parse((res.stdout || "").trim());
  } catch { /* ignore */ }
  return {
    exitCode: typeof res.status === "number" ? res.status : -1,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    json
  };
}

function loadFeaturedCatalog() {
  const data = readJsonClean(FEATURED_PATH, { categories: ["全部"], templates: [] });
  return {
    ...data,
    templates: (data.templates || []).map((t) => ({
      ...t,
      featured: true,
      coverUrl: buildRawUrl(`templates/games/${t.slug}/cover.webp`)
    }))
  };
}

async function fetchFullOpenGameCatalog({ forceRefresh = false } = {}) {
  ensureUserDataDir();
  const featured = loadFeaturedCatalog();
  const featuredMap = new Map(featured.templates.map((t) => [t.slug, t]));

  const cached = readJsonClean(CATALOG_CACHE_PATH, null);
  const cacheAgeMs = cached?.fetchedAt ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;
  if (!forceRefresh && cached && Array.isArray(cached.slugs) && cached.slugs.length > 0 && cacheAgeMs < 24 * 60 * 60 * 1000) {
    return buildMergedCatalog(cached.slugs, featuredMap, cached.fetchedAt, "cache");
  }

  let slugs = null;
  let source = "github-api";

  // 1) Try GitHub Contents API directly
  try {
    const resp = await httpRequest(`https://api.github.com/repos/${OPENGAME_REPO}/contents/templates/games`, {
      headers: { Accept: "application/vnd.github+json" },
      timeoutMs: 25000
    });
    if (resp.statusCode === 200) {
      const arr = JSON.parse(resp.text);
      if (Array.isArray(arr)) {
        slugs = arr.filter((item) => item && item.type === "dir" && item.name).map((item) => item.name);
      }
    }
  } catch { /* fallback below */ }

  // 2) Fallback to gh CLI if installed & authenticated (avoids unauthenticated rate limit)
  if (!slugs) {
    const ghRes = spawnSync("gh", ["api", `repos/${OPENGAME_REPO}/contents/templates/games`], {
      encoding: "utf8",
      timeout: 25000,
      windowsHide: true
    });
    if (ghRes.status === 0 && ghRes.stdout) {
      try {
        const arr = JSON.parse(ghRes.stdout);
        if (Array.isArray(arr)) {
          slugs = arr.filter((item) => item && item.type === "dir" && item.name).map((item) => item.name);
          source = "gh-cli";
        }
      } catch { /* ignore */ }
    }
  }

  if (!slugs || slugs.length === 0) {
    if (cached && Array.isArray(cached.slugs) && cached.slugs.length > 0) {
      return buildMergedCatalog(cached.slugs, featuredMap, cached.fetchedAt, "stale-cache");
    }
    throw new Error("无法连接 GitHub 获取 OpenGame 全部目录（可能受网络或 GitHub API 频率限制影响）；可直接使用内置 36 个精选模板或设置 GITHUB_PROXY / 登录 gh CLI 后重试。");
  }

  slugs.sort((a, b) => a.localeCompare(b));
  const fetchedAt = new Date().toISOString();
  fs.writeFileSync(CATALOG_CACHE_PATH, JSON.stringify({ fetchedAt, count: slugs.length, slugs }, null, 2), "utf8");
  return buildMergedCatalog(slugs, featuredMap, fetchedAt, source);
}

function buildMergedCatalog(slugs, featuredMap, fetchedAt, source) {
  const templates = slugs.map((slug) => {
    const f = featuredMap.get(slug);
    if (f) return f;
    const readable = slug
      .replace(/-sv$/, "")
      .split("-")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
      .join(" ");
    return {
      slug,
      nameZh: readable,
      titleEn: readable,
      category: "更多模板",
      tags: ["OpenGame"],
      summaryZh: `OpenGame 开源模板（${slug}），点击即可按需拉取到本地试玩与上架。`,
      featured: false,
      coverUrl: buildRawUrl(`templates/games/${slug}/cover.webp`)
    };
  });
  // Keep featured templates first so browsing feels curated
  templates.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.slug.localeCompare(b.slug));
  return { ok: true, source, fetchedAt, count: templates.length, templates };
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

async function downloadDirectoryViaApi(apiPath, destDir, depth = 0) {
  if (depth > 6) return;
  const resp = await httpRequest(`https://api.github.com/repos/${OPENGAME_REPO}/contents/${apiPath}`, {
    headers: { Accept: "application/vnd.github+json" },
    timeoutMs: 25000
  });
  if (resp.statusCode !== 200) {
    throw new Error(`GitHub API 返回 HTTP ${resp.statusCode}（${apiPath}）`);
  }
  const items = JSON.parse(resp.text);
  if (!Array.isArray(items)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const item of items) {
    if (item.type === "dir") {
      await downloadDirectoryViaApi(item.path, path.join(destDir, item.name), depth + 1);
    } else if (item.type === "file") {
      const fileUrl = buildRawUrl(item.path);
      const fileResp = await httpRequest(fileUrl, { timeoutMs: 45000 });
      if (fileResp.statusCode !== 200) {
        throw new Error(`下载模板文件失败（HTTP ${fileResp.statusCode}）：${item.path}`);
      }
      fs.writeFileSync(path.join(destDir, item.name), fileResp.buffer);
    }
  }
}

async function hydrateExternalDownloadIfNeeded(slug, targetDir) {
  const indexPath = path.join(targetDir, "index.html");
  if (fs.existsSync(indexPath)) return;
  try {
    const dlResp = await httpRequest(buildRawUrl("templates/game-downloads.json"), { timeoutMs: 20000 });
    if (dlResp.statusCode !== 200) return;
    const dl = JSON.parse(dlResp.text);
    const entry = dl?.games?.[slug];
    if (entry && entry.url && entry.format === "html") {
      const htmlResp = await httpRequest(entry.url, { timeoutMs: 60000 });
      if (htmlResp.statusCode === 200 && htmlResp.buffer.length > 0) {
        fs.writeFileSync(indexPath, htmlResp.buffer);
      }
    }
  } catch { /* non-fatal */ }
}

async function pullOpenGameTemplate(workspaceDir, slugRaw, folderNameRaw) {
  const slug = sanitizeSlug(slugRaw);
  const folderName = sanitizeSlug(folderNameRaw || slug);
  const destDir = resolveProjectDir(workspaceDir, folderName);
  fs.mkdirSync(path.resolve(workspaceDir), { recursive: true });

  // Strategy 1: fast git sparse-checkout (avoids GitHub API rate limit and preserves nested assets)
  let pulledBy = null;
  const tmpClone = fs.mkdtempSync(path.join(os.tmpdir(), "amp-opengame-pull-"));
  try {
    const proxy = getGithubProxyPrefix();
    const repoUrl = `${proxy}https://github.com/${OPENGAME_REPO}.git`;
    const c1 = spawnSync("git", ["clone", "--filter=blob:none", "--no-checkout", "--depth", "1", repoUrl, tmpClone], {
      encoding: "utf8",
      timeout: 60000,
      windowsHide: true
    });
    if (c1.status === 0) {
      const c2 = spawnSync("git", ["sparse-checkout", "set", "--cone", `templates/games/${slug}`], {
        cwd: tmpClone,
        encoding: "utf8",
        timeout: 30000,
        windowsHide: true
      });
      const c3 = c2.status === 0
        ? spawnSync("git", ["checkout", OPENGAME_BRANCH], { cwd: tmpClone, encoding: "utf8", timeout: 60000, windowsHide: true })
        : { status: 1 };
      const extracted = path.join(tmpClone, "templates", "games", slug);
      if (c3.status === 0 && fs.existsSync(extracted)) {
        copyDirRecursive(extracted, destDir);
        pulledBy = "git-sparse-checkout";
      }
    }
  } finally {
    try { fs.rmSync(tmpClone, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  // Strategy 2: GitHub Contents API + raw download fallback
  if (!pulledBy) {
    await downloadDirectoryViaApi(`templates/games/${slug}`, destDir);
    pulledBy = "github-api-raw";
  }

  // Hydrate externalized HTML if template is in game-downloads.json
  await hydrateExternalDownloadIfNeeded(slug, destDir);

  const insp = runPublishCli(["inspect", destDir, "--json"]);
  return {
    ok: true,
    slug,
    pulledBy,
    projectName: folderName,
    projectDir: destDir,
    inspection: insp.json || null
  };
}

function listWorkspaceProjects(workspaceDir) {
  const absRoot = path.resolve(workspaceDir);
  if (!fs.existsSync(absRoot)) return [];
  const res = runPublishCli(["scan", absRoot, "--depth", "2", "--json"]);
  const projects = (res.json?.projects || []).map((p) => {
    const rel = path.relative(absRoot, p.projectDir).replace(/\\/g, "/");
    return {
      name: rel === "" || rel === "." ? "__root__" : rel,
      label: rel === "" || rel === "." ? path.basename(absRoot) : rel,
      projectDir: p.projectDir,
      detectedKind: p.detectedKind,
      totalSizeMB: p.totalSizeMB,
      compatibleCount: p.compatibleCount
    };
  });
  return projects;
}

function resolveProjectByName(workspaceDir, nameRaw) {
  const root = path.resolve(workspaceDir);
  const name = String(nameRaw || "").trim();
  if (!name || name === "__root__" || name === ".") return root;
  // Support 1-2 nested segments safely
  const parts = name.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 2 || parts.some((p) => p === ".." || p === "." || !/^[a-zA-Z0-9\u4e00-\u9fa5._ -]+$/.test(p))) {
    throw new Error("无效的项目路径名称。");
  }
  const full = path.resolve(root, ...parts);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error("拒绝访问工作区之外的目录。");
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
    throw new Error(`项目目录不存在：${name}`);
  }
  return full;
}

function backupOriginalFiles(projectDir) {
  const backupDir = path.join(projectDir, ".studio-backup");
  fs.mkdirSync(backupDir, { recursive: true });
  for (const rel of ["index.html", "game.json"]) {
    const src = path.join(projectDir, rel);
    const dst = path.join(backupDir, rel);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}

function injectStudioOverlayIntoHtml(html, { title, accentColor, bannerText }) {
  let out = html;
  if (title) {
    const safeTitle = String(title).replace(/[<>]/g, "");
    if (/<title[^>]*>[\s\S]*?<\/title>/i.test(out)) {
      out = out.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    } else if (/<head[^>]*>/i.test(out)) {
      out = out.replace(/<head[^>]*>/i, (m) => `${m}\n<title>${safeTitle}</title>`);
    }
  }

  // Remove any previous Studio override block cleanly
  out = out.replace(/\n?<!-- amp-studio-override:start -->[\s\S]*?<!-- amp-studio-override:end -->\n?/g, "");

  const hasColor = typeof accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(accentColor.trim());
  const cleanBanner = String(bannerText || "").trim().slice(0, 48).replace(/[<>&"]/g, "");

  if (hasColor || cleanBanner) {
    const cssParts = [];
    if (hasColor) {
      cssParts.push(`:root { --amp-accent: ${accentColor.trim()}; }`);
      cssParts.push(`button, .btn { accent-color: ${accentColor.trim()}; }`);
    }
    const styleBlock = cssParts.length > 0 ? `<style data-amp-studio>${cssParts.join(" ")}</style>` : "";
    const bannerBlock = cleanBanner
      ? `<div id="amp-studio-badge" style="position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99999;pointer-events:none;background:rgba(15,23,42,.72);color:#fff;border:1px solid ${hasColor ? accentColor.trim() : "rgba(255,255,255,.28)"};backdrop-filter:blur(6px);padding:4px 12px;border-radius:999px;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);transition:opacity .6s;">${cleanBanner}</div><script>(function(){var b=document.getElementById('amp-studio-badge');if(b)setTimeout(function(){b.style.opacity='0';setTimeout(function(){b.remove();},650);},3200);})();</script>`
      : "";
    const snippet = `\n<!-- amp-studio-override:start -->${styleBlock}${bannerBlock}<!-- amp-studio-override:end -->\n`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${snippet}</body>`);
    } else {
      out += snippet;
    }
  }
  return out;
}

function customizeProject(projectDir, payload) {
  const cfgPath = path.join(projectDir, "publish.config.json");
  const prevCfg = readJsonClean(cfgPath, {}) || {};
  const nextCfg = {
    ...prevCfg,
    title: typeof payload.title === "string" && payload.title.trim() ? payload.title.trim() : prevCfg.title,
    summary: typeof payload.summary === "string" ? payload.summary.trim() : prevCfg.summary,
    version: typeof payload.version === "string" && payload.version.trim() ? payload.version.trim() : (prevCfg.version || "1.0.0")
  };
  if (payload.platforms && typeof payload.platforms === "object") {
    nextCfg.platforms = { ...(prevCfg.platforms || {}), ...payload.platforms };
  }
  if (typeof payload.accentColor === "string") nextCfg.studioAccentColor = payload.accentColor.trim();
  if (typeof payload.bannerText === "string") nextCfg.studioBannerText = payload.bannerText.trim();

  fs.writeFileSync(cfgPath, JSON.stringify(nextCfg, null, 2), "utf8");

  backupOriginalFiles(projectDir);

  const gameJsonPath = path.join(projectDir, "game.json");
  if (fs.existsSync(gameJsonPath)) {
    const gj = readJsonClean(gameJsonPath, null);
    if (gj && typeof gj === "object") {
      if (nextCfg.title) gj.title = nextCfg.title;
      if (typeof nextCfg.summary === "string" && nextCfg.summary) gj.description = nextCfg.summary;
      fs.writeFileSync(gameJsonPath, JSON.stringify(gj, null, 2), "utf8");
    }
  }

  const indexPath = path.join(projectDir, "index.html");
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, "utf8");
    const updated = injectStudioOverlayIntoHtml(html, {
      title: nextCfg.title,
      accentColor: nextCfg.studioAccentColor,
      bannerText: nextCfg.studioBannerText
    });
    fs.writeFileSync(indexPath, updated, "utf8");
  }

  const insp = runPublishCli(["inspect", projectDir, "--json"]);
  return {
    ok: true,
    config: nextCfg,
    hasBackup: fs.existsSync(path.join(projectDir, ".studio-backup")),
    inspection: insp.json || null
  };
}

function saveCoverFromDataUrl(projectDir, dataUrl) {
  const m = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) {
    throw new Error("封面格式仅支持 PNG 或 JPG Base64 Data URL。");
  }
  const ext = m[1] === "png" ? "png" : "jpg";
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    throw new Error("封面图片大小须在 1 字节至 5 MB 之间。");
  }
  const coverName = `cover.${ext}`;
  fs.writeFileSync(path.join(projectDir, coverName), buf);

  const cfgPath = path.join(projectDir, "publish.config.json");
  const prevCfg = readJsonClean(cfgPath, {}) || {};
  prevCfg.cover = coverName;
  fs.writeFileSync(cfgPath, JSON.stringify(prevCfg, null, 2), "utf8");

  const insp = runPublishCli(["inspect", projectDir, "--json"]);
  return { ok: true, coverFile: coverName, bytes: buf.length, inspection: insp.json || null };
}

function restoreProjectBackup(projectDir) {
  const backupDir = path.join(projectDir, ".studio-backup");
  if (!fs.existsSync(backupDir)) {
    throw new Error("当前项目尚未生成备份，无需还原。");
  }
  const restoredFiles = [];
  for (const rel of ["index.html", "game.json"]) {
    const src = path.join(backupDir, rel);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(projectDir, rel));
      restoredFiles.push(rel);
    }
  }
  const insp = runPublishCli(["inspect", projectDir, "--json"]);
  return { ok: true, restoredFiles, inspection: insp.json || null };
}

function buildChatCompletionsUrl(baseUrl) {
  const clean = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!clean) throw new Error("大模型 Base URL 不能为空。");
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

function extractAiJsonPayload(rawContent) {
  const text = String(rawContent || "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
  }
  // Fallback: if model returned raw HTML directly
  if (/<html[\s>]|<!doctype\s+html/i.test(text)) {
    const htmlFence = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
    return { changeNote: "已按指令更新 index.html", html: htmlFence ? htmlFence[1].trim() : text };
  }
  throw new Error("模型返回的内容无法解析为有效 JSON 或完整 HTML，未写入原文件。");
}

async function runAiModifyProject(projectDir, instruction, settingsPath = SETTINGS_PATH) {
  const prompt = String(instruction || "").trim();
  if (!prompt) throw new Error("请输入你想要修改的内容描述。");

  const llm = loadLlmSettings(settingsPath);
  if (!llm.enabled || !llm.apiKey) {
    throw new Error("尚未启用或配置大模型 API Key。你可以在顶部「大模型设置」填写任意 OpenAI 兼容接口，或直接使用左侧零模型表单修改。");
  }

  const indexPath = path.join(projectDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    throw new Error("当前项目根目录未找到 index.html，暂不支持单文件 AI 修改。");
  }
  const indexHtml = fs.readFileSync(indexPath, "utf8");
  if (indexHtml.length > 260000) {
    throw new Error(`index.html 体积 ${(indexHtml.length / 1024).toFixed(0)} KB 超过单次 AI 改写安全上限（250 KB），建议先用左侧零模型表单改皮，或在外部 Agent 中修改。`);
  }

  const designPath = path.join(projectDir, "DESIGN.md");
  const designMd = fs.existsSync(designPath) ? fs.readFileSync(designPath, "utf8").slice(0, 4000) : "";

  const endpoint = buildChatCompletionsUrl(llm.baseUrl);
  const reqBody = JSON.stringify({
    model: llm.model,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content: [
          "You are a senior HTML5 mini-game developer.",
          "Modify the provided single-file HTML5 game strictly according to the user's request while keeping it 100% playable offline with zero broken external CDN links.",
          "Respond ONLY with a valid JSON object of the form: {\"title\":\"optional new title\",\"summary\":\"optional short summary\",\"changeNote\":\"short Chinese summary of edits\",\"html\":\"complete updated index.html\"}."
        ].join(" ")
      },
      {
        role: "user",
        content: [
          `User modification request:\n${prompt}`,
          designMd ? `\nProject DESIGN.md (reference):\n${designMd}` : "",
          `\nCurrent index.html:\n${indexHtml}`
        ].join("\n")
      }
    ]
  });

  const resp = await httpRequest(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${llm.apiKey}`
    },
    body: reqBody,
    timeoutMs: 120000
  });

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    let errMsg = resp.text.slice(0, 300);
    try {
      const parsedErr = JSON.parse(resp.text);
      errMsg = parsedErr?.error?.message || errMsg;
    } catch { /* ignore */ }
    throw new Error(`大模型接口返回 HTTP ${resp.statusCode}：${errMsg}`);
  }

  const data = JSON.parse(resp.text);
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("大模型返回内容为空，未修改原文件。");

  const parsed = extractAiJsonPayload(content);
  const nextHtml = String(parsed.html || "").trim();
  if (nextHtml.length < 120 || !/(<html|<body|<canvas|<script)/i.test(nextHtml)) {
    throw new Error("模型返回的 HTML 不完整，已拒绝覆盖原文件以保护工程安全。");
  }

  backupOriginalFiles(projectDir);
  fs.writeFileSync(indexPath, nextHtml, "utf8");

  if (parsed.title || parsed.summary) {
    const cfgPath = path.join(projectDir, "publish.config.json");
    const cfg = readJsonClean(cfgPath, {}) || {};
    if (parsed.title) cfg.title = String(parsed.title).trim();
    if (parsed.summary) cfg.summary = String(parsed.summary).trim();
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), "utf8");

    const gjPath = path.join(projectDir, "game.json");
    const gj = readJsonClean(gjPath, null);
    if (gj && typeof gj === "object") {
      if (parsed.title) gj.title = String(parsed.title).trim();
      if (parsed.summary) gj.description = String(parsed.summary).trim();
      fs.writeFileSync(gjPath, JSON.stringify(gj, null, 2), "utf8");
    }
  }

  const insp = runPublishCli(["inspect", projectDir, "--json"]);
  return {
    ok: true,
    changeNote: String(parsed.changeNote || "已完成 AI 修改并自动备份原文件"),
    title: parsed.title || null,
    summary: parsed.summary || null,
    hasBackup: true,
    inspection: insp.json || null
  };
}

function readRequestBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("请求体过大。"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function isLocalHostHeader(hostHeader) {
  const h = String(hostHeader || "").toLowerCase();
  return h.startsWith("127.0.0.1") || h.startsWith("localhost") || h.startsWith("[::1]");
}

function openUrlInBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

export function createStudioServer({ workspaceDir = process.cwd(), settingsPath = SETTINGS_PATH } = {}) {
  const absWorkspace = path.resolve(workspaceDir);

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      const pathname = decodeURIComponent(reqUrl.pathname);

      // Guard against DNS rebinding / cross-site POSTs
      if (req.method === "POST" && !isLocalHostHeader(req.headers.host)) {
        return sendJson(res, 403, { ok: false, error: "Forbidden host" });
      }

      if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const html = fs.readFileSync(STUDIO_UI_PATH, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(html);
      }

      // Serve generated launchpad.html for a project
      if (req.method === "GET" && pathname.startsWith("/launchpad/")) {
        const projName = pathname.slice("/launchpad/".length).replace(/\/+$/, "");
        const projDir = resolveProjectByName(absWorkspace, projName);
        const lpPath = path.join(projDir, "dist-publish", "launchpad.html");
        if (!fs.existsSync(lpPath)) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          return res.end("Launchpad not generated yet.");
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(fs.readFileSync(lpPath));
      }

      // Live local preview static server: /preview/<projectName>/<file...>
      if (req.method === "GET" && pathname.startsWith("/preview/")) {
        const rest = pathname.slice("/preview/".length);
        const slashIdx = rest.indexOf("/");
        const projName = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
        const relFile = slashIdx === -1 || rest.slice(slashIdx + 1) === "" ? "index.html" : rest.slice(slashIdx + 1);
        const projDir = resolveProjectByName(absWorkspace, projName);
        const target = path.resolve(projDir, relFile);
        if (!target.startsWith(projDir + path.sep) && target !== projDir) {
          res.writeHead(403); return res.end("Forbidden");
        }
        let finalFile = target;
        if (fs.existsSync(finalFile) && fs.statSync(finalFile).isDirectory()) {
          finalFile = path.join(finalFile, "index.html");
        }
        if (!fs.existsSync(finalFile)) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          return res.end("Not Found");
        }
        const ext = path.extname(finalFile).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
          "Cache-Control": "no-store"
        });
        return fs.createReadStream(finalFile).pipe(res);
      }

      if (req.method === "GET" && pathname === "/api/state") {
        const registry = readJsonClean(PLATFORMS_PATH, { platforms: [], presets: {} });
        const featured = loadFeaturedCatalog();
        const cached = readJsonClean(CATALOG_CACHE_PATH, null);
        return sendJson(res, 200, {
          ok: true,
          workspaceDir: absWorkspace,
          featured,
          catalogCacheCount: cached?.count || 0,
          platforms: registry.platforms || [],
          presets: registry.presets || {},
          projects: listWorkspaceProjects(absWorkspace),
          llm: getPublicLlmSettings(settingsPath)
        });
      }

      if (req.method === "GET" && pathname === "/api/projects") {
        return sendJson(res, 200, { ok: true, workspaceDir: absWorkspace, projects: listWorkspaceProjects(absWorkspace) });
      }

      if (req.method === "GET" && pathname === "/api/templates/all") {
        const refresh = reqUrl.searchParams.get("refresh") === "1";
        const result = await fetchFullOpenGameCatalog({ forceRefresh: refresh });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && pathname === "/api/templates/pull") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const result = await pullOpenGameTemplate(absWorkspace, body.slug, body.folderName);
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && pathname === "/api/project/inspect") {
        const name = reqUrl.searchParams.get("name") || "";
        const projDir = resolveProjectByName(absWorkspace, name);
        const insp = runPublishCli(["inspect", projDir, "--json"]);
        const cfg = readJsonClean(path.join(projDir, "publish.config.json"), {}) || {};
        return sendJson(res, 200, {
          ok: true,
          projectName: name,
          projectDir: projDir,
          inspection: insp.json || null,
          config: cfg,
          hasBackup: fs.existsSync(path.join(projDir, ".studio-backup")),
          hasCoverPng: fs.existsSync(path.join(projDir, "cover.png")) || fs.existsSync(path.join(projDir, "cover.jpg")),
          hasCoverWebp: fs.existsSync(path.join(projDir, "cover.webp")),
          previewUrl: `/preview/${encodeURIComponent(name)}/`
        });
      }

      if (req.method === "POST" && pathname === "/api/project/customize") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const projDir = resolveProjectByName(absWorkspace, body.projectName);
        return sendJson(res, 200, customizeProject(projDir, body));
      }

      if (req.method === "POST" && pathname === "/api/project/cover") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const projDir = resolveProjectByName(absWorkspace, body.projectName);
        return sendJson(res, 200, saveCoverFromDataUrl(projDir, body.dataUrl));
      }

      if (req.method === "POST" && pathname === "/api/project/restore") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const projDir = resolveProjectByName(absWorkspace, body.projectName);
        return sendJson(res, 200, restoreProjectBackup(projDir));
      }

      if (req.method === "GET" && pathname === "/api/llm/config") {
        return sendJson(res, 200, { ok: true, llm: getPublicLlmSettings(settingsPath) });
      }

      if (req.method === "POST" && pathname === "/api/llm/config") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        return sendJson(res, 200, { ok: true, llm: saveLlmSettings(body, settingsPath) });
      }

      if (req.method === "POST" && pathname === "/api/project/ai-modify") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const projDir = resolveProjectByName(absWorkspace, body.projectName);
        const result = await runAiModifyProject(projDir, body.instruction, settingsPath);
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && pathname === "/api/doctor") {
        const checkAuth = reqUrl.searchParams.get("auth") !== "0";
        const args = ["doctor", "--json"];
        if (checkAuth) args.splice(1, 0, "--auth");
        const resDoc = runPublishCli(args, { timeoutMs: 60000 });
        return sendJson(res, 200, { ok: resDoc.exitCode === 0, doctor: resDoc.json, stderr: resDoc.stderr });
      }

      if (req.method === "POST" && pathname === "/api/setup") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const ids = Array.isArray(body.platforms) ? body.platforms.filter(Boolean).join(",") : "";
        const args = ["setup", "--yes", "--json"];
        if (ids) args.splice(1, 0, "--platforms", ids);
        const resSet = runPublishCli(args, { timeoutMs: 300000 });
        return sendJson(res, 200, { ok: resSet.exitCode === 0, result: resSet.json, stderr: resSet.stderr });
      }

      if (req.method === "POST" && pathname === "/api/login") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const ids = Array.isArray(body.platforms) ? body.platforms.filter(Boolean).join(",") : "";
        const args = ["login", "--json"];
        if (ids) args.splice(1, 0, "--platforms", ids);
        const resLogin = runPublishCli(args, { timeoutMs: 60000 });
        return sendJson(res, 200, { ok: resLogin.exitCode === 0, result: resLogin.json, stderr: resLogin.stderr });
      }

      if (req.method === "POST" && pathname === "/api/publish") {
        const body = JSON.parse((await readRequestBody(req)) || "{}");
        const projDir = resolveProjectByName(absWorkspace, body.projectName);
        const platforms = Array.isArray(body.platforms) ? body.platforms.filter(Boolean) : [];
        if (platforms.length === 0) {
          return sendJson(res, 400, { ok: false, error: "请至少勾选 1 个目标平台。" });
        }
        const action = String(body.action || "pack");
        const outDir = path.join(projDir, "dist-publish");
        let args;
        if (action === "submit") {
          args = ["run", projDir, "--platforms", platforms.join(","), "--out", outDir, "--execute", "--confirm-submit", "--json"];
        } else if (action === "preview") {
          args = ["run", projDir, "--platforms", platforms.join(","), "--out", outDir, "--execute", "--json"];
        } else {
          args = ["pack", projDir, "--platforms", platforms.join(","), "--out", outDir, "--json"];
        }
        const resPub = runPublishCli(args, { timeoutMs: 300000 });
        return sendJson(res, 200, {
          ok: resPub.exitCode === 0,
          exitCode: resPub.exitCode,
          report: resPub.json,
          launchpadUrl: `/launchpad/${encodeURIComponent(body.projectName)}`,
          stderr: resPub.stderr
        });
      }

      sendJson(res, 404, { ok: false, error: `Not Found: ${pathname}` });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || String(err) });
    }
  });

  return server;
}

export async function startStudioServer({ port = 4173, workspaceDir = process.cwd(), openBrowser = true } = {}) {
  const server = createStudioServer({ workspaceDir });
  const chosenPort = await new Promise((resolve, reject) => {
    let attempt = Number(port) || 4173;
    const tryListen = () => {
      server.once("error", (err) => {
        if (err.code === "EADDRINUSE" && attempt < 4200) {
          attempt += 1;
          tryListen();
        } else {
          reject(err);
        }
      });
      server.listen(attempt, "127.0.0.1", () => {
        const addr = server.address();
        resolve(typeof addr === "object" && addr ? addr.port : attempt);
      });
    };
    tryListen();
  });

  const url = `http://127.0.0.1:${chosenPort}`;
  console.log(`\n🚀 AI 小游戏本地工作台已启动：${url}`);
  console.log(`📁 工作区目录：${path.resolve(workspaceDir)}`);
  console.log(`🤖 大模型模式：可选（不配置也能浏览 OpenGame 模板、改皮、全选一键上架）`);
  console.log(`按 Ctrl+C 停止工作台。\n`);

  if (openBrowser) {
    openUrlInBrowser(url);
  }
  return { server, port: chosenPort, url };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  const args = process.argv.slice(2);
  let port = 4173;
  let workspaceDir = process.cwd();
  let openBrowser = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && args[i + 1]) port = Number(args[++i]);
    else if (args[i] === "--workspace" && args[i + 1]) workspaceDir = args[++i];
    else if (args[i] === "--no-open") openBrowser = false;
  }
  startStudioServer({ port, workspaceDir, openBrowser }).catch((err) => {
    console.error("启动 Studio 失败:", err.message);
    process.exit(1);
  });
}
