# ProcrastiMate

A focus timer. Name the thing you're avoiding, set a timer, and stay with it until the brain is full.

**Live site:** https://procrastimate-chi.vercel.app/

![A session: the red has filled most of the brain](docs/screenshots/session.jpg)

Version 1 was built in summer 2025. Version 2 was rebuilt in December 2026.

## What it does

- **Focus:** sessions of 25, 45 or 60 minutes, or your own length up to 3 hours, with rain or focus music
- **Motivation:** quotes from 11 athletes, speakers and authors, and two short speeches, performed word by word
- **Stats:** your week, streak, records, weekly goals and saved quotes
- **Coach:** a chat with an AI coach for when you're stuck

You can look around without an account. It also opens and works without internet, except for signing in and the coach.

| Stats, with the app's sample data | On a phone |
|---|---|
| <img src="docs/screenshots/stats.jpg" width="560" alt="Stats: bars for each day of the week, a half-filled brain and records"> | <img src="docs/screenshots/phone.jpg" width="170" alt="A session on a phone"> |

## Run it

The app has no build step and no packages.

```bash
git clone https://github.com/Saad647504/procrastimate.git
cd procrastimate
python3 -m http.server 8000 -d src
```

Then open http://localhost:8000. Accounts made there are real accounts. The coach only answers the live site.

## How it works

**The timer** (`timer.js`) doesn't count ticks. It saves the clock time when the session ends, so a refresh, a hidden tab or a sleeping computer can't make it wrong. A session that ends while the app is closed is counted the next time it opens, once.

**The statistics** (`stats.js`) all come from one record: minutes and sessions for each day. A day is your own calendar day, not the day in London.

**Saving** (`store.js`, `record.js`, `account.js`). A guest's record stays in the browser. With an account, every change gets a number and waits in a list on the device until the account has it. The account remembers the last number from each device, so a change that is sent twice counts once, and two devices add up. `firestore.rules` only lets people reach their own document.

**The brain** (`brain.js`) is one image with a WebGL2 shader. The image tells the shader how deep each fold is and when the red gets there. The fill is the real progress of the session. Browsers without WebGL2 get the same brain on a normal canvas (`brain2d.js`), from pictures and light data that `tools/brain-pictures.mjs` makes with the real shader.

**The coach** (`coach-worker/`) is a small Cloudflare Worker. It keeps the OpenAI key and the coach's instructions out of the page, and limits how many messages it takes.

## Built with

- HTML, CSS and JavaScript modules, WebGL2, Web Audio and a service worker
- Firebase Authentication and Cloud Firestore
- Cloudflare Workers and the OpenAI API for the coach
- Node's test runner, Playwright and the Firebase emulator for the tests
- Vercel for hosting and GitHub Actions for running the tests

## Tests

You need Node 20 or newer, Java and Chrome.

```bash
cd tests
npm ci
npm run unit         # dates, streaks, the timer and saving
npm run e2e:chrome   # the whole app in Chrome, on a computer and a phone screen

npx playwright install firefox webkit
npm run e2e          # the same in Chrome, Chrome without WebGL2, Firefox and WebKit (Safari's engine)
```

Accounts run in Firebase's emulator and the coach's replies are made up, so the tests never touch real data. They also run on GitHub with every push.

## License

MIT for the code. [CREDITS.md](CREDITS.md) lists the fonts, sounds, voices and quotes.

## Contact

Saad Bachaoui: [LinkedIn](https://www.linkedin.com/in/saad-bachaoui-b1323633b/), [email](mailto:sbach081@uottawa.ca)
