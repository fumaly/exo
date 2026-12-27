# Installation

## Requirements

- Node.js **22 or newer**
- npm, pnpm, yarn or bun

## Create a new project

The official way to start is the framework CLI:

```bash
npx @fumaly/exo create my-app
cd my-app
npm run dev
```

It prompts for a template (`minimal`, `dashboard`, `blog`, `forms`), a package manager and whether
to initialize git, then installs dependencies. Non-interactive usage:

```bash
npx @fumaly/exo create my-app --template dashboard --package-manager pnpm --yes
```

Generate only, without installing dependencies or initializing git:

```bash
npx @fumaly/exo create my-app --no-install --no-git
```

See [create](./create.md) for every option.

## Install into an existing project

The framework is published as the `@fumaly/exo` package:

```bash
npm install @fumaly/exo
# or
pnpm add @fumaly/exo
```

The package provides the `exo` CLI (`node_modules/.bin/exo`), the runtime imports (`@fumaly/exo`, `@fumaly/exo/server`, `@fumaly/exo/jsx-runtime`), and TypeScript declarations. Its single runtime dependency is `esbuild`.

## Editor / TypeScript setup

@fumaly/exo apps use `jsx: "react-jsx"` with `jsxImportSource: "@fumaly/exo"`, which makes TSX compile against exo's JSX runtime. The template's `tsconfig.json` is a good starting point:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@fumaly/exo",
    "moduleResolution": "bundler",
    "strict": true
  }
}
```

## Upgrades

@fumaly/exo follows semver within 0.x: patch releases are safe upgrades, minor releases may add features and deprecate behavior. See [CHANGELOG.md](https://github.com/fumaly/exo/blob/main/CHANGELOG.md) for release notes.
