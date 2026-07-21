import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @escolent/ai-gateway (lib/ai, linked via "file:../lib/ai" in package.json)
  // ships raw TypeScript with no build step of its own (its package.json
  // "main"/"types" point straight at index.ts) — that is deliberate, it's a
  // local package, not something we publish. Next.js normally never runs its
  // TS/JSX transform on anything inside node_modules (it assumes third-party
  // packages are pre-compiled JS already), so without this it fails to
  // resolve/parse the package at all. `transpilePackages` is Next's
  // documented escape hatch for exactly this "local workspace package with
  // untranspiled source" case.
  transpilePackages: ["@escolent/ai-gateway"],
  turbopack: {
    // Turbopack refuses to resolve files outside its detected project root
    // (see node_modules/next/dist/docs/.../turbopack.md, "Root directory").
    // `web/`'s own package-lock.json makes Next detect `web/` itself as that
    // root, but `@escolent/ai-gateway` is a `file:../lib/ai` symlink that
    // resolves OUTSIDE `web/` — so without this, Turbopack can't follow it
    // at all. Setting root to the repo root (parent of both `web/` and
    // `lib/ai/`) is exactly the documented fix for a linked dependency
    // living outside the project directory. Kept even though we currently
    // force webpack (see package.json) so nothing has to change here the day
    // Turbopack's own bug (below) is fixed upstream and `--webpack` is dropped.
    root: path.join(__dirname, ".."),
  },
  experimental: {
    // lib/ai/'s own tsconfig uses `module: NodeNext`, which requires every
    // relative import to spell out `.js` even though the file on disk is
    // `.ts` (the standard modern-Node-ESM-TypeScript convention — the `.js`
    // specifier is what the eventual compiled output would be named). There
    // is no compiled output here (lib/ai ships raw source — see
    // `transpilePackages` above, and the plan's explicit "lib/ai/ unchanged,
    // consumed as-is"), so the bundler needs to be told "when you see a `.js`
    // import specifier, also try `.ts`". This is webpack's
    // `resolve.extensionAlias`, exposed here as a Next.js experimental flag.
    //
    // IMPORTANT: this does NOT work under Turbopack as of Next 16.2.10 —
    // confirmed by hand during this build (`next build` with Turbopack still
    // fails to resolve lib/ai's internal `./batch.js` etc. with this flag
    // set; `next build --webpack` succeeds). This is a known, OPEN upstream
    // Next.js issue: https://github.com/vercel/next.js/issues/82945
    // ("Turbopack: support importing .ts/.tsx via .js extension (parity with
    // webpack resolve.extensionAlias)"). A community patch package exists
    // (`next-turbopack-nodenext`) but it works by reaching into Turbopack's
    // internals to paper over a bug Vercel hasn't shipped a fix for yet —
    // that's a fragile dependency to take on for an MVP, so `package.json`'s
    // dev/build scripts instead pin `--webpack` explicitly (slower than
    // Turbopack, zero new dependencies, zero unofficial-internals risk).
    // Revisit once #82945 ships: drop `--webpack` from package.json and this
    // extensionAlias + the turbopack.root above should keep working as-is.
    extensionAlias: {
      ".js": [".ts", ".tsx", ".js"],
    },
  },
};

export default nextConfig;
