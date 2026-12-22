# Contribution-square profile system

The profile is assembled from small animated SVGs rather than Markdown badges or conventional cards. Each SVG uses the same dark GitHub-inspired surfaces, emerald activity scale, cyan/violet accents, pixel-square construction, and SMIL animations. The name is drawn from square glyphs; no portrait photo was supplied, so none is synthesized.

## Files

```text
README.md
assets/
  hero.svg
  about.svg
  stack.svg
  stats.svg
  languages.svg
  contributions.svg
  streak.svg
  projects.svg
  certifications.svg
  links.svg
  footer.svg
data/
  github-data.json                 # last successful public-data snapshot
scripts/
  config.js                        # profile content, links, palette, project descriptions
  github-data.js                   # GitHub GraphQL client, snapshot validation, streak calculations
  grid.js                          # square grids, outlines, language apportionment
  animations.js                    # shared SVG shell and SMIL square effects
  generate.js                      # writes all SVG assets
  photo-to-grid.js                 # optional 40x40 grayscale-to-square portrait converter
  generate.test.js                 # API/data and visual-generation tests
.github/workflows/
  update-profile.yml               # daily Node.js 22 build and asset commit
package.json
```

## Data integrity

`scripts/github-data.js` requests the public contribution calendar, annual commit/PR/issue contributions, public owned repositories, stars, and language byte totals through GitHub GraphQL. It verifies the daily contribution sum against GitHub's calendar total. The language matrix is exactly 100 cells using the largest-remainder method, so displayed percentages come from measured public-repository language bytes rather than estimates.

Current and longest streaks are calculated from consecutive non-zero days in the returned calendar window. A current streak allows today or yesterday to be the latest active date. The streak window is limited to the contribution calendar returned by GitHub; it is not claimed to be an all-time streak.

If GitHub's API request fails, the generator validates and uses `data/github-data.json`, the last successful public-data snapshot. If there is no valid snapshot, generation fails instead of publishing made-up values. The saved JSON contains public profile statistics and repository metadata only; it never contains the Actions token.

The visual treatment is decoration: square depth, glow, staggered construction, towers, and graph extrusion are visual effects. Every number, contribution cell, streak, repository count, star count, and language allocation is data-derived.

## Run locally

Requires Node.js 22+ and a GitHub token that can read public user/repository data. The generator has no npm dependencies.

```sh
export GITHUB_USER=Vishnu-Varadhan-M
export GITHUB_TOKEN=your_read_only_github_token
npm test
npm run generate
```

With GitHub CLI already authenticated, omit `GITHUB_TOKEN`; the script uses `gh auth token`. Open the generated `assets/*.svg` files in a browser to preview their SMIL animations.

## Update content and appearance

- Edit profile text, project descriptions, links, credentials, technologies, and colors in `scripts/config.js`.
- The shared emerald/cyan/violet animation system and square depth live in `scripts/animations.js`; square allocation, borders, and language apportionment live in `scripts/grid.js`.
- The pixel identity glyph patterns are in `scripts/generate.js`. Change `config.name` to another supported glyph string or add glyph definitions there.
- Run `npm run generate` after edits. All 11 assets are rewritten from the latest API response or, if GitHub is unavailable, the validated last-known-good snapshot.
- Run `npm test` before publishing. Open the generated SVGs in a browser and inspect their accessibility descriptions.

### Optional real-photo portrait

The supplied reference is an infographic, not a headshot, so no portrait is included by default. If Vishnu later provides a real photo, crop it to the desired face framing and convert a copy to an ASCII 40x40 grayscale PGM:

```sh
magick my-photo.jpg -resize 40x40! -colorspace Gray -depth 8 \
  -define pgm:format=ascii -compress none /tmp/profile-photo.pgm
node scripts/photo-to-grid.js /tmp/profile-photo.pgm
npm run generate
```

This writes `assets/profile-grid.json`, which the hero generator automatically reads to build a 40x40 portrait from four green contribution-square intensity levels. The original photo is not copied into the repository. Review the pixel result before committing `profile-grid.json`; committing it publishes a recognizable derived portrait on the public profile.

## GitHub Actions

`.github/workflows/update-profile.yml` runs daily at 00:17 UTC, on manual dispatch, and when its source code or README changes. It uses the repository-provided `GITHUB_TOKEN` with `contents: write` to read public GraphQL data and commit only changed SVGs plus the public snapshot. No personal access token or secret setup is required for Actions. Manual rerun: **Actions → Rebuild contribution-square profile → Run workflow**.

The SVGs are self-contained images with `<animate>`/`<animateTransform>` and no JavaScript. GitHub never runs arbitrary README JavaScript; SVG animation support depends on GitHub's image rendering and the viewer's SVG support. The layout stays readable in GitHub dark and light themes, and CSS reduces motion where the renderer honors `prefers-reduced-motion`.
