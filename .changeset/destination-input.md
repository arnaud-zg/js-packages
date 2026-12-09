---
"shiplane": minor
"@shiplane/github": minor
---

Breaking: the ship action's input is `destination`, not `environment`: `<provider>/<environment>`
such as `fly/production` for apps, or a channel such as `latest` for npm packages. `shiplane setup`
writes a `ship.yml` whose input, run name and job use `destination`. In an existing `ship.yml`,
rename the manual run's `environment` input, `inputs.environment` and the `environment:` key given
to the action to `destination`; the job's own `environment:` stays.
