# JobSpy Sidecar Service (OPTIONAL — OFF by default)

Wraps the open-source [`jobspy`](https://github.com/speedyapply/JobSpy) scraper
library behind a small HTTP API so the Node server can pull listings from boards
**without public APIs**: Indeed, Glassdoor, ZipRecruiter, Google, Bayt, Naukri.

## ⚠️ Operator notice

These boards prohibit automated access in their ToS. Run this **only for
personal job hunting**, keep volumes low (`results_wanted <= 50`, poll interval
>= 15 minutes), and accept that a board may block your IP. The Node connector is
flag-gated `JOBSPY_ENABLED=false` by default.

## Run locally

```bash
cd apps/jobspy-service
pip install .
uvicorn jobspy_service.main:app --port 8200
```

## API

- `GET /health` → `{status, uptime_seconds}`
- `POST /search`
  ```json
  {
    "searches": [
      {
        "term": "freelance developer",
        "location": "",
        "country_indeed": "USA",
        "sites": ["indeed", "glassdoor"],
        "results_wanted": 15,
        "hours_old": 72,
        "is_remote": false
      }
    ]
  }
  ```
  Response: `{jobs: [...], errors: [...], count}` — each job has
  `external_id, site, title, company, location, url, description, job_type,
  is_remote, date_posted`.

## Docker

```bash
docker build -t jobradar-jobspy apps/jobspy-service
docker run -p 8200:8200 jobradar-jobspy
```

Then enable on the Node side:

```env
JOBSPY_ENABLED=true
JOBSPY_SERVICE_URL=http://localhost:8200
JOBSPY_SEARCHES_JSON=[{"term":"freelance developer","sites":["indeed","glassdoor"],"is_remote":true}]
```
