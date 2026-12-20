import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("robots.txt allows Googlebot and crawlers on public pages while protecting private paths", () => {
  const robots = fs.readFileSync("public/robots.txt", "utf8");
  assert.match(robots, /User-agent:\s*Googlebot/i);
  assert.match(robots, /User-agent:\s*\*/i);
  assert.match(robots, /Allow:\s*\//i);
  assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m);
  assert.match(robots, /^Disallow:\s*\/api\//m);
  assert.match(robots, /^Disallow:\s*\/admin\//m);
  assert.match(robots, /^Disallow:\s*\/account\//m);
  assert.match(robots, /^Disallow:\s*\/saved\s*$/m);
  assert.match(robots, /^Disallow:\s*\/driver\s*$/m);
  assert.match(robots, /^Disallow:\s*\/driver-portal\s*$/m);
  assert.match(robots, /^Sitemap:\s*https:\/\/moryongo\.online\/sitemap\.xml\s*$/m);
});

test("sitemap.xml uses https://moryongo.online and excludes private/authenticated routes", () => {
  const sitemap = fs.readFileSync("public/sitemap.xml", "utf8");
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length >= 10, "expected public routes in sitemap.xml");
  assert.ok(locs.includes("https://moryongo.online/"), "homepage must be in sitemap");
  for (const loc of locs) {
    assert.ok(loc.startsWith("https://moryongo.online/"), `unexpected domain in sitemap: ${loc}`);
    assert.doesNotMatch(loc, /\/(saved|driver|driver-portal|admin|account|api)(\/|$)/);
  }
  assert.equal(new Set(locs).size, locs.length, "sitemap URLs must be unique");
});

test("index.html is publicly indexable with canonical and structured data for moryongo.online", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /<meta name="robots" content="index,\s*follow"\s*\/?>/i);
  assert.doesNotMatch(html, /noindex/i);
  assert.match(html, /<link rel="canonical" href="https:\/\/moryongo\.online\/"\s*\/?>/i);
  assert.match(html, /<meta property="og:url" content="https:\/\/moryongo\.online\/"\s*\/?>/i);
  assert.match(html, /<script type="application\/ld\+json">/i);
});

test("vercel.json is valid JSON preserving static SEO files and noindex on private paths", () => {
  const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  assert.ok(Array.isArray(vercel.rewrites) && vercel.rewrites.length > 0);
  assert.ok(vercel.rewrites[0].source.includes("robots"));
  assert.ok(vercel.rewrites[0].source.includes("sitemap"));
  const headerSources = vercel.headers.map((h) => h.source);
  assert.ok(headerSources.includes("/robots.txt"));
  assert.ok(headerSources.includes("/sitemap.xml"));
  assert.ok(headerSources.includes("/saved"));
  assert.ok(headerSources.includes("/driver-portal"));
  assert.ok(!headerSources.includes("/"));
});
