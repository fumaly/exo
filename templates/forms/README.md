# **JANGO_APP_TITLE**

A forms template built with [Jango](https://github.com/fumaly/jango): a server-validated route action,
a `use server` action, pending states and both field-level and form-level errors.

## Getting started

```bash
__JANGO_INSTALL_COMMAND__
__JANGO_DEV_COMMAND__
```

Open http://localhost:3000 and submit the contact form with invalid data to see the validation
response.

## What this template demonstrates

| Feature               | Where                                            |
| --------------------- | ------------------------------------------------ |
| Route action          | `action` export in `src/pages/index.tsx`         |
| Server action         | `src/actions/feedback.ts` (`'use server'`)       |
| Field errors          | Returned as data and rendered under each input   |
| Form-level errors     | Thrown by the action, read with `useFormError()` |
| Pending states        | `<SubmitButton>` + `useFormStatus()`             |
| Success feedback      | Rendered from `useActionData()`                  |
| No-JavaScript support | The contact form posts to the route action       |

Values are preserved after a failed submission, and submit buttons disable themselves while the
request is in flight.

## Structure

```
src/
  app.tsx              # header, content, footer
  app.css              # form and layout styles
  actions/
    feedback.ts        # "use server" action
  pages/
    index.tsx          # /          contact form (route action)
    feedback.tsx       # /feedback  rating form (server action)
```

## Next steps

1. Persist submissions in `src/actions/feedback.ts`.
2. Redirect after success with `redirect('/thanks')` (imported from `jango-web/router`).
3. Add a `src/pages/error.tsx` boundary for unexpected loader or action failures.

## Scripts

| Script          | Description                       |
| --------------- | --------------------------------- |
| `jango dev`     | Development server                |
| `jango build`   | Production build                  |
| `jango preview` | Build and serve the build on 4173 |
| `jango deploy`  | Build and emit deploy artifacts   |
| `jango start`   | Serve the production build        |
| `jango routes`  | Show the route table              |
| `jango check`   | Diagnose configuration and routes |
