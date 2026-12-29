# ISEVA - Interactive Software Engineering with Voice AI

**Practice engineering by speaking, debugging, and predicting—not just watching tutorials.**

> **Live Demo:** [https://iseva.vercel.app/](https://iseva.vercel.app/)  


![ISEVA Overview](public/screenshots/hero.png)

---

## Core Idea

Most developers "learn" by reading articles or watching videos passively—everything makes sense until an interview or a real production outage hits and their mind goes blank.

**ISEVA flips that habit.** Instead of passively consuming content, every practice session forces you to think actively:

1. **Pick a sharp goal** instead of trying to learn everything at once.
2. **Explain concepts out loud** using your voice, like you would with a mentor or interviewer.
3. **Debug realistic incidents** and defend trade-offs under pressure.
4. **Predict what happens next** on diagrams or code snippets *before* seeing the answer.
5. **Lock a daily, time-boxed focus slot** that ends at a hard stop with one crisp takeaway.

It also works across **English and 10 Indian languages** (powered by Sarvam AI), so you can speak naturally while keeping technical engineering terms in English.

---

## Who Is This For?

- **Software engineers preparing for interviews** who want to get fluent at explaining system design, databases, and backend trade-offs out loud.
- **Self-taught developers and students** who watch plenty of tutorials but freeze when asked *"why does this break?"* or *"walk me through it."*
- **Working developers** who want short, focused 15–45 minute daily practice habits without setting up complex tools or getting lost in endless study lists.
- **Multilingual learners** who think more comfortably in Hindi, Tamil, Telugu, Kannada, Bengali, Marathi, Gujarati, Malayalam, Odia, Punjabi, or English.

---

## How ISEVA Uses Sarvam AI

ISEVA runs its entire voice and AI learning loop on **Sarvam AI**—keeping all requests on the server (`src/app/api/`) so your `SARVAM_API_KEY` is never exposed to the browser.

| Sarvam AI Product | Role in ISEVA | Why It Was Used |
| --- | --- | --- |
| **Sarvam Token Factory** | Managed GPU inference & API platform serving our Sarvam models (`sarvam-105b-conversations` and `sarvam-prism`) | Hosts model inference on Sarvam-operated GPUs in India with automatic scaling, prompt caching (reusing repeated context at lower cost), and a single API key—so we don't have to manage GPU infrastructure. |
| **Sarvam 105B** (`sarvam-105b-conversations`) | Conversational AI brain across **Scope**, **Voice Tutor**, **Teach-Back**, **Incident Lab**, and **Predict Lab** | Tuned specifically for natural, multi-turn dialogue in English and 10 Indian languages—including romanized and code-mixed speech—with a 32K context window so replies stay concise and easy to speak aloud. |
| **Saaras** (Speech-to-Text) | Transcribes spoken answers in **Voice Tutor**, **Teach-Back**, and **Predict Lab** (*Speak Guess*, up to 29-second clips) | Handles Indian accents, background noise, and mid-sentence switching between regional languages and English technical terms accurately. Supports 22 Indian languages plus English with 5 output modes and optional keyterm prompting (`saaras:v4`). |
| **Bulbul** (Text-to-Speech) | Speaks prompts, follow-ups, revealed answers, and takeaways aloud across the voice tabs | Generates natural, expressive Indian speech across English and 10 Indian languages, handling code-mixed text, acronyms, dates, and numbers smoothly with configurable pace, pitch, and loudness. |
| **Sarvam Prism** (`sarvam-prism`) | Fast structured decisions (`POST /v2/systemone`) for classification, routing, guardrails, or scoring | A lightweight "System-1" decision model built on Sarvam 105B that returns calibrated probabilities for yes/no, pick-one, and ordered-score questions—with zero generated text to parse and ultra-low latency (~44 ms median). |

---

### Why Each One Matters Here

- **Sarvam Token Factory**  
  Acts as the infrastructure backbone behind ISEVA's AI calls. Because models run on Indian GPU infrastructure with prompt caching, multi-turn tutoring stays fast and cost-efficient without us running or scaling GPUs ourselves. It also supports one consistent API key and SDK (`sarvamai`) across our server routes.

- **Sarvam 105B (`sarvam-105b-conversations`)**  
  Drives the open-ended thinking in the workspace: asking follow-up questions, running production incident roleplay, giving feedback on your explanations, and building custom 4-step Predict Lab walkthroughs. It is designed specifically to sit between Speech-to-Text and Text-to-Speech inside a voice workflow.

- **Saaras (Speech-to-Text)**  
  Lets learners speak naturally instead of typing out long explanations. With **Saaras v4** (`saaras:v4`), one model covers 22 Indian languages plus Indian and Global English, supports five output formats (`transcribe`, `translate`, `verbatim`, `translit`, `codemix`), accepts synchronous REST uploads under 30 seconds (matching Predict Lab's 29-second clip cap), and supports keyterm prompting so technical words aren't misheard.

- **Bulbul (Text-to-Speech)**  
  Closes the voice loop so practice feels like talking with a real mentor. **Bulbul v4 Flash** (`bulbul:v4-flash`) offers 200+ persona voices across 11 languages (10 Indian languages + English) with under 250 ms time-to-first-audio and context-aware pronunciation of Indian English, numbers, and acronyms. **Bulbul v3** (`bulbul:v3`) remains available as the classic 30+ voice option on the TTS API. In **Predict Lab**, audio skips raw code blocks so you only hear crisp conceptual questions and takeaways.

- **Sarvam Prism (`sarvam-prism`)**  
  Complements Sarvam 105B when a step needs a fast, reliable *decision* rather than a full paragraph of text. Instead of prompting a chat model and parsing JSON, Prism directly scores options for yes/no (`noul`), pick-one (`choice`, order-independent across 2–255 options), and ordered-scale (`score`, 2–10 levels) questions—returning calibrated probabilities.

---

## Features

Everything lives inside one clean workspace (`/app`) with **6 focused tabs**:

### 1. Scope
Define exactly what you want to master right now as a tight, focused learning contract. That active topic automatically feeds into other tools (like your daily **Focus Slot**).

### 2. Voice Tutor
Have a back-and-forth voice conversation on your chosen topic. Speak your thoughts, get follow-up questions, and spot gaps in your understanding quickly.

### 3. Teach-Back
Test whether you truly understand a concept by explaining it in your own words. You get direct feedback on what you nailed and what you missed.

![Voice Tutor and Teach-Back](public/screenshots/tutor-teachback.png)

### 4. Incident Lab
Step into realistic production outages and backend failure scenarios. Investigate clues, pick your next move, and defend your reasoning—or generate a brand-new incident scenario on demand.

![Incident Lab](public/screenshots/incident-lab.png)

### 5. Focus Slot
A distraction-free daily scheduler and timer:
- Choose a start time, session length (**15**, **25**, or **45 minutes**), and schedule (**Every day**, **Weekdays**, or **Mon / Wed / Fri**).
- **Add to Calendar (`.ics`):** Exports a standard recurring calendar file with a built-in reminder that works in Google Calendar, Apple Calendar, and Outlook.
- **Browser alerts & built-in audio chimes:** No external sound files needed.
- **Synced wall-clock timer:** Switch freely between Voice Tutor, Incident Lab, and Teach-Back—your countdown never resets or drifts.
- **Guided 5-stage flow** scaled to your chosen length (for a 25-minute slot: 3m Warm-Up Recall → 5m Core Mental Model → 10m Guided Practice → 5m Teach-Back Check → 2m Wrap-Up).
- **Hard stop & takeaway log:** Stops cleanly when time is up and saves a 1-sentence takeaway (stores your last 30 entries locally).

![Focus Slot](public/screenshots/focus-slot.png)

### 6. Predict Lab
Interactive **Predict-Before-Reveal** walkthroughs that force your brain to commit to an answer before seeing the explanation:
- **Animated SVG system diagrams** for architecture topics (works cleanly in both light and dark modes with zero heavy charting libraries).
- **Focused code cards** for SQL and backend concurrency topics (lines highlight only *after* you reveal).
- **Voice or text predictions:** Speak your guess (up to 29 seconds per clip with a live mic meter and mic selector) or type it before revealing.
- **Concise audio playback:** Reads only the short question, answer, and takeaway aloud—never reading code blocks line by line.
- **4 built-in walkthroughs:**
  - *Token Bucket Under Traffic Bursts* (System Design · Core · Diagram)
  - *Cache-Aside Stale Write Race* (Caching · Senior · Diagram)
  - *Composite Index Column Order* (Databases · Core · Code)
  - *Spot the Double-Charge Race* (Backend Reliability · Staff · Code)
- **Custom walkthrough generator:** Type any concept or edge case (like *"JWT refresh token rotation race condition"*) to create a fresh 4-step walkthrough saved locally.

![Predict Lab](public/screenshots/predict-lab.png)

---

## Architecture

ISEVA keeps things intentionally simple, fast, and private: **no database, no login wall, and no exposed API keys.**

```mermaid
flowchart TB
  subgraph Browser["User's Browser (Client)"]
    UI["Workspace UI\n(Scope · Voice Tutor · Teach-Back ·\nIncident Lab · Focus Slot · Predict Lab)"]
    Rec["useVoiceRecorder Hook\n(Mic Capture + Level Meter)"]
    Local["localStorage\n(Progress, Custom Decks,\nSchedule, Timer, Takeaways)"]
    Native["Browser APIs\n(Web Audio Chimes · Notifications ·\n.ics Calendar Download)"]
  end

  subgraph Server["Next.js App Router (Server API Routes)"]
    STT["POST /api/stt\n(Speech-to-Text)"]
    TTS["POST /api/tts\n(Text-to-Speech)"]
    INC["POST /api/incident\nPOST /api/incident/generate"]
    PRED["POST /api/predict/generate"]
    Other["Additional workspace routes\n(Scope / Tutor / Teach-Back)"]
  end

  subgraph AI["Sarvam AI (External)"]
    Sarvam["Sarvam Chat, STT & TTS APIs\n(API Key kept server-side)"]
  end

  UI <--> Local
  UI --> Native
  Rec --> STT
  UI <--> TTS
  UI <--> INC
  UI <--> PRED
  UI <--> Other
  STT --> Sarvam
  TTS --> Sarvam
  INC --> Sarvam
  PRED --> Sarvam
  Other --> Sarvam
```

### How It Works
1. **Everything you create stays in your browser:** Your focus schedule, running timer, completed takeaways, custom walkthroughs, and step progress are saved directly in `localStorage`.
2. **Your API key never reaches the browser:** Every AI call (speech-to-text, text-to-speech, incident roleplay, and custom walkthrough generation) goes through Next.js API routes under `src/app/api/`.
3. **Focus Slot works completely offline:** Once the page loads, the countdown timer, chimes, notifications, and `.ics` calendar export need zero network calls.
4. **Built-in content works even without an API key:** The built-in Predict Lab walkthroughs and Focus Slot work immediately, even if AI generation isn't configured yet.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js (App Router) + React |
| **Language** | TypeScript |
| **Styling** | Tailwind CSS (light & dark theme tokens) |
| **Icons** | Lucide React |
| **Diagrams** | Custom theme-aware SVG with CSS & `<animateMotion>` |
| **AI / Voice** | Sarvam AI (Chat, Speech-to-Text, Text-to-Speech) |
| **Client Storage** | Browser `localStorage` |
| **Calendar & Audio** | Pure TypeScript RFC 5545 `.ics` generator + Web Audio API |

---

## Project Structure

```text
├── public/
│   └── screenshots/                    # README screenshots
├── src/
│   ├── app/
│   │   ├── app/                        # Main workspace page (/app)
│   │   └── api/
│   │       ├── stt/route.ts            # Speech-to-text proxy
│   │       ├── tts/route.ts            # Text-to-speech proxy
│   │       ├── incident/
│   │       │   ├── route.ts            # Incident Lab roleplay endpoint
│   │       │   └── generate/route.ts   # Custom incident generator
│   │       └── predict/
│   │           └── generate/route.ts   # Custom 4-step Predict Lab generator
│   ├── components/
│   │   └── workspace/
│   │       ├── WorkspaceShell.tsx      # Main navigation shell (6 tabs)
│   │       ├── incident/
│   │       │   └── IncidentRoleplayPanel.tsx
│   │       ├── focus/
│   │       │   └── FocusSlotPanel.tsx
│   │       └── predict/
│   │           ├── PredictRevealPanel.tsx
│   │           └── PredictVisualDiagram.tsx
│   ├── hooks/
│   │   └── useVoiceRecorder.ts         # Mic recording, level meter & device selection
│   ├── lib/
│   │   ├── sarvam.ts                   # Sarvam AI client, model config & error helper
│   │   ├── storage.ts                  # Safe localStorage helpers
│   │   ├── utils.ts                    # Shared styling helper (cn)
│   │   ├── incidents.ts                # Built-in incident scenarios
│   │   ├── focusCalendar.ts            # .ics export, timer phases & Web Audio chimes
│   │   └── predictDecks.ts             # 4 built-in walkthrough decks & AI prompt
│   └── types/
│       └── iseva.ts                    # Shared TypeScript interfaces
└── .env.local                          # Local environment variables
```

*(Other tab panels and API routes live alongside the folders above inside `src/components/workspace/` and `src/app/api/`.)*

---

## How to Run Locally

### Prerequisites
- **Node.js 18+** (Node 20 LTS recommended)
- **npm** (comes with Node.js)
- A **Sarvam AI API key** for voice (STT/TTS) and AI features — get one from the [Sarvam AI Key Management portal](https://indus.sarvam.ai/key-management?ref=docs)
- A modern browser (Chrome, Edge, Safari, or Firefox) with microphone access for voice features

### Step 1: Clone the repository
```bash
git clone [https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPO.git](https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPO.git)
cd YOUR_REPO
```

### Step 2: Install dependencies
```bash
npm install
```

### Step 3: Set up environment variables
Create a `.env.local` file in the root folder and add your Sarvam AI API key:

```env
SARVAM_API_KEY=your_sarvam_api_key_here
```

### Step 4: Start the development server
```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser (or go straight to **[http://localhost:3000/app](http://localhost:3000/app)** to launch the workspace).

### Step 5: Test a production build (optional)
Before pushing to deploy, verify TypeScript and Next.js build cleanly:
```bash
npm run build
npm start
```

---

## Configuration & Details

### Environment Variables
| Variable | Required | Purpose |
| --- | --- | --- |
| `SARVAM_API_KEY` | Yes (for voice & AI features) | Authenticates server-side requests to Sarvam AI (Chat, STT, TTS). |


### Browser Permissions
- **Microphone:** Needed for **Voice Tutor**, **Teach-Back**, and **Speak Guess** in **Predict Lab**. Browsers allow microphone access only on `localhost` or **HTTPS**.
- **Notifications:** Needed only if you click **Enable Browser Reminders** in **Focus Slot**. If you prefer offline reminders on your phone or desktop, use **Add to Calendar (`.ics`)** instead.
- **Audio Playback:** Browsers sometimes block autoplay until you click a button; clicking **Start Session**, **Hear Question**, or **Reveal** unlocks audio smoothly.


### Calendar Export (`.ics`)
The Focus Slot exporter follows the **RFC 5545** standard (UTC timestamps, persistent event UID, CRLF line endings, UTF-8 byte-safe line folding, `RRULE` recurrence, and `VALARM` reminder) so the downloaded file imports cleanly into Google Calendar, Apple Calendar, and Microsoft Outlook.

---

## Deploying to Vercel

1. Push your code to GitHub.
2. Go to [vercel.com](https://vercel.com), click **Add New Project**, and import your repository.
3. Under **Environment Variables**, add `SARVAM_API_KEY` (and any optional variables from `src/lib/sarvam.ts`).
4. Click **Deploy**.
5. Once live, copy your HTTPS URL and paste it at the top of this `README.md`.

*(Vercel provides HTTPS automatically, which is required for microphone access and browser notifications.)*

---
