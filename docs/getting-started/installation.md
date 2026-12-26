# Installation

## Requirements

- Node.js **22 or newer**
- npm, pnpm or yarn

## Create a new project

The fastest path is the `create` command, which scaffolds a working app:

```bash
npx exo.js create my-app
cd my-app
npm install
npm run dev
```

Pass `--install` to install dependencies as part of creation:

```bash
npx exo.js create my-app --install
```

## Install into an existing project

exo.js is published as the `exo.js` package:

```bash
npm install exo.js
```

The package provides the `exo` CLI (`node_modules/.bin/exo`), the runtime imports (`exo.js`, `exo.js/server`, `exo.js/jsx-runtime`), and TypeScript declarations. Its single runtime dependency is `esbuild`.

## Editor / TypeScript setup

exo.js apps use `jsx: "react-jsx"` with `jsxImportSource: "exo.js"`, which makes TSX compile against exo's JSX runtime. The template's `tsconfig.json` is a good starting point:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "exo.js",
    "moduleResolution": "bundler",
    "strict": true
  }
}
```

## Upgrades

exo.js follows semver within 0.x: patch releases are safe upgrades, minor releases may add features and deprecate behavior. See [CHANGELOG.md](https://github.com/fumaly/exo/blob/main/CHANGELOG.md) for release notes.
