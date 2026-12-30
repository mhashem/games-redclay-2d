# Deploying to Netlify

`.github/workflows/deploy.yml` builds the game on GitHub and sends the finished `dist/` to Netlify.

| Push or merge to | What happens | Netlify credits |
| --- | --- | --- |
| `main` | A draft, always at the same address: `https://draft--<site>.netlify.app` | None for the deploy |
| `release` or `release/...` | `npm run ci`, then the live site | 15 |

- The last push to any release branch is what is live, so do not push to an old one unless it should go live again.
- Releases go through a pull request, so that the sanity check plays first (`docs/SANITY.md`).
- To go back to an earlier version, publish the older deploy in Netlify. That costs nothing.

**Set up once**
- GitHub, Settings, Secrets and variables, Actions: `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`.
- If the Netlify project is linked to this repository, set its builds to "Stopped builds". Otherwise Netlify deploys on its own as well, and pays for it.
