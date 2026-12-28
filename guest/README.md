# FluentLoop guest preview

Open http://127.0.0.2:3100/ while the preview is running. This service is independent of the personal app. From the repository root, run the following in Windows PowerShell to start it if stopped.

    .\guest\start-preview.ps1

Use -Offline to omit Groq. The default preview reads the existing Groq key into the Node process environment only. The key stays outside the guest directory. Use a separate restricted Groq project for any public instance.

## Scope

The server serves four fixed assets, a health check, and a bounded tutor endpoint. It uses no database, personal API, account or persistent chat store. It keeps short-lived rate counters keyed by signed random browser cookies. Up to ten requests per minute per guest, 25 per minute overall, 500 per 24-hour window overall and three concurrent calls per process. A new cookie resets the guest limit. Server restarts reset all counters. Set provider-side spending limits before public use.

Guests sharing a browser profile share progress. Only completion flags are saved. An explicit reset removes only this app's progress key. Typed drafts and chat threads stay on the page. Sending a tutor message transmits its text and up to four previous turns to Groq. Browser speech features may rely on external services. Guest AI has no live web search.

## Reproduce from the repository root

    .\.venv312\Scripts\python.exe -B -X utf8 guest/build_catalog.py
    node --test guest/privacy.test.mjs
    node guest/verify.mjs
    node guest/mobile.mjs

The build uses the pinned curriculum file list and an in-memory SQLite database. Restart the preview after rebuilding. Browser tests use the frontend Playwright installation and isolated browser contexts. Add --live to verify.mjs only to send two synthetic greetings to Groq.

## Local verification

- Catalog SHA-256 5a429ddd429376748c2fbce16284f620b8788ff2a8e1075975fb19736abba663
- 317 lesson pages, 892 accepted answers through the browser, 118 writing areas, 27 roleplay openings. Checked a wrong choice, retry, resume, profile isolation, and reset.
- Live synthetic A1 and C2 responses received. Provider routing and limits also tested with a mock.
- 172 listening requests matched their scripts. Microphone and speech playback simulated. Physical devices and other browsers remain unverified.
- Mobile overflow checks at 360 px passed. Private API and file routes unavailable. Guest payload checks passed for known sensitive markers. This is not a comprehensive security review.

## Public release boundary

Local preview only. The catalog contains draft learning material and answer keys. It has not been independently approved. Confirm publication rights and explicit approval of the reviewed catalog before releasing. Do not upload the personal repository or local configuration. For a separate guest-only build, include Dockerfile, .dockerignore, server.mjs, catalog.json and the three files under public only. No private scripts, databases, account files, audio recordings or backups are needed. The Render startup guard requires HTTPS RENDER_EXTERNAL_URL and GUEST_RELEASE=approved. Set GROQ_API_KEY as a server secret only. Do not enable a public release until authorized. The container and Render environment have not been tested.
