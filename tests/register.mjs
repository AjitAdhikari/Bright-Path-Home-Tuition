// Lets `node --test` run the app's TypeScript modules directly (Node ≥ 23.6
// strips types natively) by teaching Node two things Next.js normally handles:
//   • the "@/…" path alias from tsconfig.json, with extensionless imports
//   • the "server-only" marker package (a no-op outside Next's bundler)
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      import { existsSync } from "node:fs";
      import { pathToFileURL, fileURLToPath } from "node:url";
      import path from "node:path";
      const root = ${JSON.stringify(process.cwd())};
      const exts = ["", ".ts", ".tsx", "/index.ts"];
      function find(base) {
        for (const e of exts) if (existsSync(base + e) && (e || /\\.[cm]?[jt]sx?$/.test(base))) return base + e;
        return null;
      }
      export async function resolve(spec, ctx, next) {
        if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
        if (spec.startsWith("@/")) {
          const hit = find(path.join(root, spec.slice(2)));
          if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
        }
        if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:")) {
          const hit = find(path.join(path.dirname(fileURLToPath(ctx.parentURL)), spec));
          if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
        }
        return next(spec, ctx);
      }
    `)
);
