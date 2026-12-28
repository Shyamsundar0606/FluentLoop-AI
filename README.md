# FluentLoop AI

**Learn French from first words to advanced conversation.**

FluentLoop AI is a student-built French learning project with lessons, exercises, conversations, speaking practice and an AI tutor. Choose your level and work at your own pace.

## Try it online

**[Open FluentLoop AI](https://fluentloop-ai.onrender.com)**

The public guest version works without an account. Progress is saved in your browser. The free Render service may take a little time to wake up after inactivity.

![Live guest dashboard showing the tutor and A1–C2 levels](docs/images/guest-home.png)

## What you can practise

- **Lessons** explain French vocabulary, grammar and everyday situations.
- **Exercises** include multiple choice, sentence building, written answers, hints and feedback.
- **Conversations** let you practise situations from greetings to advanced debate.
- **AI Tutor** accepts English or French questions and shows a French reply with an English translation. Use Listen for French audio.
- **Microphone** lets you select English or French. After you consent, a recognized question is sent automatically and the French reply is played aloud. Browser support and microphone permission are required.
- **Guest progress** stays in the current browser profile. Clearing browser storage or using the reset button removes that guest progress.

The public tutor uses Groq GPT-OSS 20B for A1–B1 and GPT-OSS 120B for B2–C2. French playback uses an available French device voice or the server's Piper SIWIS voice. Browser speech recognition may send audio to the browser provider. Tutor messages and recent turns go to Groq, so avoid sharing private information.

## Screenshots

### Lessons by level

![A1 lesson library](docs/images/guest-lessons.png)

### Guided exercises

![A1 exercise with choices and a hint](docs/images/guest-exercise.png)

### Conversation practice

![C2 conversation practice](docs/images/guest-conversation.png)

### Bilingual AI tutor

![French tutor reply with English translation](docs/images/guest-tutor.png)

## Learning path

The guest library contains **317 lessons, 892 scored exercises, 118 writing or transfer tasks and 27 conversation scenarios** across six levels.

| Level | Focus | Guest lessons |
|---|---|---:|
| A1 | First sounds, greetings and everyday basics | 75 |
| A2 | Travel, shopping and past experiences | 50 |
| B1 | Connected stories and opinions | 50 |
| B2 | Arguments, detailed comprehension and register | 50 |
| C1 | Complex sources, formal communication and nuance | 46 |
| C2 | Precise expression, interpretation and rhetoric | 46 |

The guest A1 count includes 12 introductory A0 preparation lessons. The personal database tracks these separately. The material is draft learning content and does not provide official CEFR certification. Qualified French review and empirical assessment calibration remain important.

## Public guest and private local versions

The public site serves a standalone guest application from *guest/*. It does not expose the personal database, accounts, recordings or learning history. Its tutor key is configured as a server-side Render environment variable.

The full local application in *frontend/* and *backend/* also supports saved learning history, writing revisions, assessments, vocabulary review, AI conversation history and local speech services. It can use Groq with Ollama as a local fallback. Its optional live search uses sources such as Open-Meteo, Google News and Wikipedia. The public guest tutor has no live web search.

## Run the personal app on Windows

These commands are for an already configured personal installation with its existing private settings, models and database. Read the [personal setup guide](docs/learning/personal-local-operation.md) before configuring a new installation.

~~~powershell
cd "D:\shyam\Projects\FluentLoop AI"
.\scripts\start_personal_local.ps1 -CheckOnly
.\scripts\start_personal_local.ps1 -ApproveProtectedServices -RecoveryPrerequisitesSatisfied
~~~

Open [the local dashboard](http://127.0.0.1:3000). Keep the startup console open. The launcher checks service ownership and storage, including 30 GiB free on C: and 50 GiB free on D:. Only start after the documented recovery prerequisites are satisfied.

To stop the services started by the launcher, use another PowerShell window.

~~~powershell
cd "D:\shyam\Projects\FluentLoop AI"
.\scripts\stop_personal_local.ps1
~~~

Startup does not import curriculum or migrate the protected database. Preserve existing volumes and backups when troubleshooting.

## Technology

| Component | Purpose |
|---|---|
| Next.js, React, TypeScript, Tailwind CSS | Personal learning interface |
| FastAPI, Python, PostgreSQL, Alembic | APIs, saved records and schema migrations |
| Redis | Supporting runtime state and rate limits |
| Groq, Ollama | Cloud tutoring and local fallback |
| Faster-Whisper, Piper | Speech recognition and French audio |
| Node.js, Docker, Render | Standalone public guest service |
| Pytest, Playwright, GitHub Actions | Automated tests and CI |

## Explore the repository

~~~text
backend/app/           Python APIs, AI, speech and learning services
backend/alembic/       Database migrations
backend/content/       Curriculum source and draft lessons
backend/scripts/       Authoring and validation tools
backend/tests/         Backend tests
frontend/app/          Personal application pages
frontend/components/   Shared interface components
frontend/e2e/          Browser tests
guest/                 Standalone guest site and Render Docker build
scripts/               Personal startup and shutdown
docs/                  Setup, curriculum and verification guides
~~~

## Development and testing

Use a disposable test database for migrations and integration tests. Never run destructive tests against personal data.

~~~powershell
cd frontend
npm ci
npm run lint
npm run typecheck
npm run build
cd ..

# With the Python environment and test dependencies installed
cd backend
..\.venv312\Scripts\python.exe -m pytest tests -ra
cd ..
~~~

See the [guest guide](guest/README.md) for local guest testing and the [verification report](docs/verification/PERSONAL_LOCAL_COMPLETION.md) for limitations and isolated browser-test setup.

## Privacy and deployment

The public guest service uses only the standalone guest assets and a server-side GROQ_API_KEY configured in Render Environment settings. GUEST_RELEASE=approved enables the reviewed guest build. Never put API keys in frontend code or commit them to GitHub. Set provider-side usage limits for a public tutor.

Private configuration, database contents, backups, recordings, model weights, virtual environments and dependency caches stay outside Git. Guest progress is separate from personal learning records.

## Further reading

- [Personal setup and shutdown](docs/learning/personal-local-operation.md)
- [Curriculum coverage and gaps](docs/learning/COMPETENCY-AUDIT.md)
- [Assessment and progression](docs/learning/ASSESSMENT-AND-PROGRESSION.md)
- [Roadmap practice update](docs/learning/ROADMAP-PRACTICE-UPDATE.md)
- [Content authoring](docs/content/content-authoring-guide.md) and [safe imports](docs/content/content-import-guide.md)
- [Ollama setup](docs/ai/ollama-setup.md)
- [Speech recognition](docs/speech/faster-whisper-setup.md), [French audio](docs/speech/french-tts-setup.md) and [speech privacy](docs/security/speech-data-privacy.md)

## Developer

**Shyamsundar Sasikumar**
MSc in Computer Security, EPITA, Paris, France
[shyamsundar.sasikumar@gmail.com](mailto:shyamsundar.sasikumar@gmail.com)
