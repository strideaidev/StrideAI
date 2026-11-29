// @ts-check
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  {
    ignores: ["dist/**", "taskdist/**", "out/**", "node_modules/**", "test/.build/**", "test/screens/.build/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "tasks/src/**/*.ts"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as" }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-console": "error",
      "prefer-const": "error",
      // Trusted Types is enforced at runtime; these keep raw HTML sinks out of the code in the first place.
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='DOMParser']", message: "Parse markup with parseInert from lib/inertHtml." },
        { selector: "MemberExpression[property.name=/^(innerHTML|outerHTML)$/]", message: "Render with React or set textContent instead." },
        {
          selector: "CallExpression[callee.property.name=/^(insertAdjacentHTML|createContextualFragment)$/]",
          message: "No HTML string sinks.",
        },
        {
          selector: "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/]",
          message: "No HTML string sinks.",
        },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Render with React elements instead." },
      ],
    },
  },
  // Layers point one way: lib imports nothing from the app, and platform (Azure DevOps and the browser host) only lib.
  {
    files: ["src/lib/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["../*"], message: "lib holds helpers with no app imports." }] }] },
  },
  {
    files: ["src/platform/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/assistant/*", "**/chat/*", "**/features/*", "**/settings/*", "**/entries/*"],
              message: "platform may import only lib; pass what it needs in as arguments.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/lib/inertHtml.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["tasks/src/**/*.ts"],
    languageOptions: { globals: { ...globals.node } },
    rules: { "no-console": "off" },
  },
  {
    files: ["test/**/*.{ts,tsx,js}", "build/**/*.cjs", "*.config.js", "webpack.config.js"],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-require-imports": "off",
      "no-console": "off",
    },
  },
  prettier,
);
