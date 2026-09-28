# Research homepage

Static personal website for Sebastian Koch. Open `index.html`, or preview locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then visit http://127.0.0.1:8000. No dependency install or build step is needed.

## Homepage design

The homepage uses semantic HTML, an editorial layout, local typography, and light
and dark themes. All publication and biography content lives in `index.html`;
styles are in `styles/home.css`, with optional interactions in `script/home.js`.
Project pages keep their existing styles. The CV is maintained separately under
`files/cv_latex/`.

The September 2026 redesign is isolated in one commit, immediately after
`25e3987` (the previous website, including all publication and CV updates).
Undo the redesign with `git revert <redesign-commit>`; this preserves history
and restores the previous homepage. No content migration is involved.

Original website adapted from ruthcfong.github.io (original from jonbarron.info).
