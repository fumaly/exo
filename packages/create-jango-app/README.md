# create-jango-app

Scaffold a new Jango application.

```bash
npx create-jango-app my-app
cd my-app
npm run dev
```

`create-jango-app` installs dependencies and asks which template to use: `minimal`, `dashboard`,
`blog` or `forms`. To skip the prompts:

```bash
npx create-jango-app my-app --template dashboard --yes
```

`jango create` runs the same scaffolder, so `npx jango-web create my-app` gives the same result.

## Options

| Option                      | Description                                         |
| --------------------------- | --------------------------------------------------- |
| `-t, --template <name>`     | Template to use (default: `minimal`)                |
| `--pm, --package-manager`   | `npm`, `pnpm`, `yarn` or `bun`                      |
| `--dir <path>`              | Target directory (default: `./<project-name>`)      |
| `-y, --yes`                 | Accept defaults without prompting                   |
| `--install`, `--no-install` | Install dependencies (default) or skip installation |
| `--git`, `--no-git`         | Initialize a git repository, or skip it             |
| `-h, --help`                | Show help                                           |
| `-v, --version`             | Show the version                                    |

## Programmatic use

```js
import { scaffoldProject } from 'create-jango-app';

await scaffoldProject({ projectName: 'my-app', template: 'minimal', install: false });
```

## License

MIT
