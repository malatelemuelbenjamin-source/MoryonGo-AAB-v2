import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const wwwDir = path.join(rootDir, "app", "src", "main", "assets", "www");

if (!fs.existsSync(distDir)) {
  console.error("Error: dist/ does not exist. Run `npm run build` first.");
  process.exit(1);
}

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });
fs.cpSync(distDir, wwwDir, { recursive: true });

console.log(`Synced ${distDir} -> ${wwwDir}`);
