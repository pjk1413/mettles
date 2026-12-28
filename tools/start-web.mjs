// Starts the production web server from its standalone build, the way the container does.
process.env.HOSTNAME ??= "127.0.0.1";
process.env.PORT ??= "3100";
await import("../apps/web/.next/standalone/apps/web/server.js");
