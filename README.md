# Eastpointe invitational surveys

Two small Netlify sites for the Eastpointe 9-Hole Ladies.

| Folder | What it is | Live |
|---|---|---|
| `queen-bee-survey/` | Committee survey for the Queen Bee Invitational (vote, volunteer, results) and the printable report (`site/report.html`) | https://eastpointe-queen-bee-survey.netlify.app |
| `member-survey/` | Away-invitational preferences survey for members, the passcode results page (`site/admin.html`) and the draw (`site/draw.html`) | https://eastpointe-invitational-preferences.netlify.app |

Each folder is deployed on its own: `site/` is published and `netlify/functions/` holds the server functions. Answers are stored in Netlify Blobs on each site, not in this repository.

## Not in this repository (on purpose)
- `member-survey/private/data.mjs`: the golf member numbers and the results passcode fingerprint. The member survey's functions import it, so it must be present locally before deploying `member-survey`. Keep it private.
- Survey answers and the member list spreadsheet.
