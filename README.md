# Aria, a voice agent for Aura Skincare

Aria answers customer calls in the browser, by voice, in English, Hindi and Hinglish. She looks up orders, cancels them, answers policy questions and passes difficult calls to a person. The support manager controls how she speaks and sees how every call went.

**Live app:** https://aria-voice-agent-np4z.onrender.com

Why it is built this way: [DECISIONS.md](DECISIONS.md)

![The page where you talk to Aria](docs/talk-page.png)

## Try it

Open the app in Chrome, go to **Talk to Aria**, click **Start Call** and allow the microphone. The **Test orders** tab lists every sample order and its phone digits.

| Say this | What should happen |
|---|---|
| "Where is my order? ORD 101, 4321" | She checks both, then tells you it is out for delivery |
| "I want to cancel ORD 103", then "1177" | She repeats the order, waits for a clear yes, then cancels it |
| "Cancel ORD 105", then "7345" | She refuses, because it has already shipped |
| "ORD 106 arrived broken", then "2468" | She hands you to a person, with a summary on screen |
| "What is the capital of France?" | She brings you back to Aura |
| "Mujhe Hindi mein baat karni hai" | She switches to Hindi |

**Reset demo data**, in the same tab, puts the original orders back.

## Run it yourself

You need [Node.js 24](https://nodejs.org) and free API keys from [Google AI Studio](https://aistudio.google.com) (Gemini), [Deepgram](https://deepgram.com) and [Sarvam](https://www.sarvam.ai).

```bash
git clone https://github.com/adishshah29-eng/aria-voice-agent.git
cd aria-voice-agent
npm ci
cp .env.example .env
```

Put your three keys in `.env`, then start it:

```bash
npm run dev
```

Open http://localhost:5173. The keys stay on the server and are never sent to the browser.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` then `npm start` | Runs the finished app at http://localhost:3001 |

Calls are saved in a local file, `data/aria.db`. To keep them on a host that wipes its disk, set `DATABASE_URL` and `DATABASE_TOKEN` to a hosted libSQL database. `render.yaml` has the settings for Render.

## How it works

![Architecture: browser, server, AI services and database](docs/architecture.png)

The browser sends microphone sound to our server over a WebSocket. **Deepgram** turns it into text, **Gemini** decides what to say, and **Sarvam** turns that into a voice.

### One reply

![The steps from the customer speaking to Aria answering](docs/one-reply.png)

Aria starts speaking as soon as her first sentence is ready, instead of waiting for the full answer. If a Gemini model is slow or has reached its limit, a backup model answers.

### Rules live in code

Gemini can only *ask* for a tool. Our code decides if it is allowed, so no prompt or custom instruction can get around the checks. This is what happens before an order is cancelled:

<img src="docs/cancel-order.png" alt="The checks before an order is cancelled" width="480">

### After the call

![How the record, summary and quality score are made](docs/after-the-call.png)

The order, tools and handoff in the record come from our code. Gemini only judges things like the customer's mood and the reason for the call.

## Section 4 option: C, call quality score

It helps the support manager, who can't listen to every call. Each finished call gets a score out of 100, and every lost mark shows the exact line that lost it.

| Part | Marks | The question | Who checks it |
|---|---|---|---|
| Accuracy | 30 | Was everything she said true? | AI reviewer 1 |
| Policy | 30 | Did she follow the rules? | AI reviewer 1 |
| Help | 25 | Did the customer get what they called for? | AI reviewer 2 |
| Smoothness | 15 | Was it quick, with no repeats or technical problems? | Our code |

The reviewers only find the problems. Our code takes away the marks, so the same problems always cost the same. A big failure also limits the total: one serious mistake means 50 at most, a customer who got no help means 40, and calls with more big problems go down to 30 or 10. A correct "no" under the policy is a good answer, and a customer who hangs up early is not counted against Aria. 85 or more is good, 60 to 84 needs work, and below 60 is poor.

I chose it because Aria exists to give customers a better experience, and we can only improve that if we can measure it. The scores are shown on a small manager dashboard.

## Where to find things

| Folder or file | What is inside |
|---|---|
| `server/call.ts` | One live call, from start to end |
| `server/tools.ts` | The three tools and their rules |
| `server/persona.ts` | Aria's instructions, tone and language |
| `server/gemini.ts` | The AI models and their backups |
| `server/deepgram.ts`, `server/sarvam.ts` | Speech to text, and text to speech |
| `server/records.ts`, `server/summary.ts`, `server/quality.ts` | The call record, summary and score |
| `shared/` | Settings, policies and types used by both sides |
| `web/src/` | The call page, control panel, history and dashboard |
| `web/src/home/` | The home page |

## What is missing or limited

- **Three calls at a time.** The free Gemini limit allows about that many. The next caller is told that Aria is busy.
- **Reply time depends on Gemini.** In my tests on my own computer, about half the replies started in 1.5 seconds or less and most in under 2 seconds, but some are slower.
- **The quality score depends on AI reviewers,** so it can miss a mistake or be too strict. That is why it quotes the line.
- **No login.** Everyone who opens the app shares the same orders and call history. That is fine for a demo, not for real customers.
- **The handoff to a person is simulated,** as the brief asks.
- **Not fully tested yet:** noisy rooms and real phones.
