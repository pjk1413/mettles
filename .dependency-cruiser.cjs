// Layer rules. See ARCHITECTURE.md. Each "comment" is the fix shown when a rule fails.
const DOMAIN = "^packages/core/src/(?!providers/)([^/]+)/";
const DATABASE = "(^|/)node_modules/(drizzle-orm|postgres)/";
const rule = (name, comment, from, to) => ({ name, severity: "error", comment, from, to });
module.exports = {
  forbidden: [
    rule("packages-never-import-apps", "Packages are shared by every app. Move the code you need into a package.", { path: "^packages/" }, { path: "^apps/" }),
    rule("checker-stays-isolated", "The checker opens addresses strangers type in, so it must never reach the database, core or UI. Put checking code in packages/checks and pass in what it needs.", { path: "^(apps/checker|packages/checks)/" }, { path: `^(packages/(core|ui)|apps/(web|worker))/|${DATABASE}` }),
    rule("base-depends-on-nothing", "packages/base holds only the clock, the log and small helpers. Move code with dependencies elsewhere.", { path: "^packages/base/" }, { path: "^(apps|packages/(core|checks|ui))/" }),
    rule("apps-use-public-entry", "Import a domain only through its index, like @mettles/core/sites. Export what you need from that index.", { path: "^apps/" }, { path: "^packages/core/src/", pathNot: ["/index\\.ts$", "^packages/core/src/providers/http\\.ts$"] }),
    rule("apps-do-not-touch-the-database", "Database code belongs in a domain's repo.ts. Call the domain's service from the app.", { path: "^apps/" }, { path: DATABASE }),
    rule("web-and-worker-never-fetch-targets", "Customer-supplied addresses are opened only by the checker service. Call the checker provider from a service instead.", { path: "^(apps/(web|worker)|packages/core)/", pathNot: "\\.test\\.ts$" }, { path: "^packages/checks/src/net/" }),
    rule("types-are-pure", "types.ts holds only zod schemas and types. Move logic to service.ts.", { path: DOMAIN + "types\\.ts$" }, { path: "^packages/core/src/", pathNot: ["/types\\.ts$"] }),
    rule("config-reads-types-and-env", "config.ts may use types.ts and providers/env.ts only.", { path: DOMAIN + "config\\.ts$" }, { path: "^packages/core/src/", pathNot: ["/types\\.ts$", "^packages/core/src/providers/env\\.ts$"] }),
    rule("repo-below-service", "repo.ts and schema.ts may use their own domain's types, config and schema, other domains' schema.ts for foreign keys and joins, and providers. Call other domains from service.ts.", { path: DOMAIN + "(repo|schema)\\.ts$" }, { path: "^packages/core/src/", pathNot: ["^packages/core/src/providers/", "^packages/core/src/$1/(types|config|schema)\\.ts$", "^packages/core/src/[^/]+/schema\\.ts$"] }),
    rule("service-uses-own-layers-and-other-indexes", "service.ts may use its own domain's files, providers, and other domains through their index.ts.", { path: DOMAIN + "service[a-z-]*\\.ts$" }, { path: "^packages/core/src/", pathNot: ["^packages/core/src/providers/", "^packages/core/src/$1/(types|config|repo|service)[a-z-]*\\.ts$", "^packages/core/src/[^/]+/index\\.ts$"] }),
    rule("database-only-in-repos", "Only repo.ts, schema.ts and providers/db.ts talk to the database. Move the query into a repo.", { path: "^packages/core/src/", pathNot: ["/(repo|schema)[a-z-]*\\.ts$", "^packages/core/src/providers/", "\\.test\\.ts$"] }, { path: DATABASE }),
    rule("providers-know-no-domains", "Providers are cross-cutting and must not depend on a domain. Pass what they need as arguments.", { path: "^packages/core/src/providers/", pathNot: "\\.test\\.ts$" }, { path: DOMAIN }),
    rule("no-react-in-core", "packages/core has no UI. Put components in packages/ui or the app.", { path: "^packages/(core|checks|base)/" }, { path: "(^|/)node_modules/(react|react-dom|next)/" }),
    rule("ui-is-presentational", "packages/ui renders data it is given. Fetch data in the app and pass it in as props.", { path: "^packages/ui/", pathNot: "\\.test\\.tsx?$" }, { path: `^packages/core/src/(?!.*/index\\.ts$)|${DATABASE}` }),
    rule("no-circular", "Break the cycle by moving the shared part down a layer.", {}, { circular: true }),
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(\\.next|/dist)/" },
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "require", "node", "default"], extensions: [".ts", ".tsx", ".js", ".mjs"] },
  },
};
