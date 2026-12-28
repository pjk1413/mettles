import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

const newDate = { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Use now() from @mettles/base (or core/providers) so tests can control the time." };
const dateNow = { selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']", message: "Use now() from @mettles/base (or core/providers) so tests can control the time." };
const random = { selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']", message: "Use node:crypto for keys and ids. Nothing in Mettles should be random otherwise." };
const rawHtml = { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Render text as text. Names, records and page titles come from strangers." };

// Every message says how to fix the problem, because the agent reads these.
export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "**/next-env.d.ts", "db/migrations/**", "design/**", "test-results/**", "playwright-report/**", ".cache/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ["**/*.{ts,tsx,mjs}"],
    rules: {
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-len": ["error", { code: 260, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreRegExpLiterals: true }],
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-properties": ["error", { object: "process", property: "env", message: "Read settings through env() from @mettles/core/providers, and add new ones to its schema." }],
      "no-restricted-syntax": ["error", newDate, dateNow, random, rawHtml],
    },
  },
  {
    files: ["apps/*/app/**/route.ts"],
    rules: {
      "no-restricted-syntax": ["error", newDate, dateNow, random,
        { selector: "CallExpression[callee.property.name='json'][callee.object.name=/^req(uest)?$/]", message: "Parse request bodies with parseJson(request, schema) from @mettles/core/http." },
        { selector: "MemberExpression[property.name='searchParams']", message: "Parse query strings with parseQuery(request.url, schema) from @mettles/core/http." },
      ],
    },
  },
  {
    // The web app and core never open addresses directly; the checker does.
    files: ["packages/core/src/!(providers)/**/*.ts", "apps/worker/src/**/*.ts", "apps/web/app/**/route.ts"],
    ignores: ["**/*.test.ts"],
    rules: { "no-restricted-globals": ["error", { name: "fetch", message: "Outside calls go through a provider in packages/core/src/providers. Customer-supplied addresses go through the checker provider." }] },
  },
  {
    // Allowed exceptions, each for a stated reason: these files are where the restricted thing lives.
    files: ["packages/core/src/providers/env.ts", "packages/base/src/clock.ts", "packages/base/src/log.ts", "apps/*/src/main.ts", "apps/web/instrumentation.ts", "tools/**", "tests/**", "**/*.test.ts", "*.config.ts", "apps/*/next.config.ts"],
    rules: { "no-restricted-properties": "off", "no-restricted-syntax": "off", "no-console": "off" },
  },
);
