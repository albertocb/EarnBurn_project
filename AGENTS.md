# EarnBurn Project 🏋️‍♂️

**EarnBurn** is a React Native mobile application built with Expo, designed for advanced workout programming and tracking. It focuses on periodization and seamless workout execution.

## 📱 About the App

While built with web-standard technologies (React, TypeScript), this is a **native mobile application** (iOS/Android).

### Key Features

#### 1. Workout Planning (Periodization)
-   **Macrocycles & Mesocycles**: Create long-term training blocks tailored to specific goals (e.g., Hypertrophy, Strength).
-   **Microcycles (Weekly Plans)**: Detailed weekly views (Day A, Day B, etc.) with specific focuses.
-   **Exercise Library**: Comprehensive database of exercises categorized by muscle group and pattern.

#### 2. Smart Execution
-   **Draft System**: customize your daily workout before starting.
-   **Smart Swaps**: specific equipment busy? Swap exercises for valid alternatives directly from the plan.
-   **Active Session**: "Start" a workout to carry your plan into a live logging session with rest timers and set tracking.

#### 3. Offline-First
-   Local database using SQLite ensures your data is always available, even without an internet connection.

## 🛠 Tech Stack

-   **Framework**: [React Native](https://reactnative.dev/) + [Expo SDK 54](https://expo.dev/)
-   **Routing**: [Expo Router](https://docs.expo.dev/router/introduction/) (File-based routing)
-   **State Management**: [Zustand](https://github.com/pmndrs/zustand)
-   **Database**: [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) + [Drizzle ORM](https://orm.drizzle.team/)
-   **Styling**: Custom theme system (StyleSheet)
-   **Language**: [TypeScript](https://www.typescriptlang.org/)

## 🚀 Getting Started

1.  **Install Dependencies**
    ```bash
    npm install
    ```

2.  **Start the App**
    ```bash
    npx expo start
    ```

3.  **Run on Device/Simulator**
    -   Press `i` for iOS Simulator.
    -   Press `a` for Android Emulator.
    -   Scan the QR code with the Expo Go app on your physical device.

## 🤝 Contributor Onboarding

If you are new to the project, follow the first-week contributor plan:

- [`docs/FIRST_WEEK_CONTRIBUTOR_PLAN.md`](docs/FIRST_WEEK_CONTRIBUTOR_PLAN.md)

This guide provides a day-by-day learning path, low-risk starter tickets, and a definition of done for your first week.

### Node version

Use Node 22 or 24 LTS. On Node 26 the Expo CLI of SDK 54 cannot download
Expo Go (`TypeError: fetch failed`: its bundled undici 6 is incompatible with
Node's newer built-in fetch). If you stay on a newer Node, install Expo Go on
the emulator once by hand and the CLI will reuse it:

```bash
curl -fLO https://github.com/expo/expo-go-releases/releases/download/Expo-Go-54.0.8/Expo-Go-54.0.8.apk
adb install -r Expo-Go-54.0.8.apk
```

## ✅ Checks

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # planner, analytics and the SQLite data layer (node:test)
npm run test:ui     # component tests (Jest, files in __tests__/)
```

`npm test` runs the repositories and migrations against a real SQLite engine
(Node's built-in `node:sqlite`, Node 22.16 or newer); see `tests/helpers/sqlite.js`.

## 🤖 Choosing a model (AI agents)

Owner's rule, to save tokens: use every Claude model available to the account, and pick for each task the cheapest one that does it well.

-   **Haiku**: simple, mechanical tasks (lookups, checking a status, searching files, changing texts).
-   **Sonnet**: everyday work (contained code changes, emulator testing, documentation, releases).
-   **Opus**: complex work (features across several parts, database and migrations, hard bugs).
-   **Fable**: only the hardest, or when Opus was not enough.

Choose the model when a task starts. Simple, independent parts may go to a subagent on a cheaper model if that really saves. If a model has shown it cannot solve a problem, move up (to Fable if needed, whatever its cost) instead of retrying. Never cut back on testing or on care for the user's data, and do not switch models in the middle of a running task.

## 🚦 Shared computer: builds and emulators (AI agents)

The owner develops EarnBurn and other apps on one computer. Across all of them: at most **one build** at a time, at most **two emulators**, and only **one emulator while a build runs**. If it does not fit, wait. Never close an emulator or stop a build, Metro or any process you did not start.

Always build and open emulators through `scripts/turno.sh`, which waits for its turn, runs the command and gives the turn back:

```bash
scripts/turno.sh                        # what is running and what fits
scripts/turno.sh --app earnburn compilar -- COMMAND    # wait, then build
scripts/turno.sh --app earnburn emulador -- emulator -avd EarnBurn_Light -port 5556 -no-snapshot -no-audio -feature -ModemSimulator
```

-   `npm run release` asks for the turn by itself. Always use `--app earnburn`.
-   It can wait up to an hour: run it in the background. Exit code 75 means it got no turn and the message says why. It also waits for free memory (6 GB to build, 5 GB for an emulator), not counting what the turns already granted are still going to take.
-   Never stop `turno.sh` with `kill -9`: it frees the turn and leaves what it launched running. Ctrl+C or a normal `kill` stops both.
-   Never run `gradlew --stop` (it can stop another app's build). Build with `--no-daemon`, and with `--max-workers=2` (`GRADLE_WORKERS=2`) while an emulator is open.
-   The turn lasts as long as the command, so start Metro (port 8081) separately, and close your own emulator when done: `adb -s emulator-5556 emu kill`.
-   `turno.sh` is shared with the owner's other apps on this computer, with its locks in `~/.local/state/turno-android/`. Do not change it in this repository only.

## 📂 Project Structure

-   `app/`: Application screens and routes (Expo Router).
-   `src/components/`: Reusable UI components.
-   Pop-up messages use `showDialog` (`src/store/dialogStore.ts`, drawn by `src/components/DialogHost.tsx`), never React Native's `Alert.alert`. Set `tone: 'warning'` for failures and warnings; a `destructive` button makes it red by itself. News that needs no answer (saved, restored, locked) goes in the brief bar, `showNotice` (`src/store/noticeStore.ts`).
-   `src/store/`: Zustand state stores (User, Program, Workout Draft).
-   `src/db/`: Database schema and client configuration.
-   `src/repositories/`: Data access layer.
-   `src/services/`: Plan generation and analytics (pure logic).
-   `src/training/`: Rest times, progression hints, set validation.
-   `src/theme/`: Design tokens (Colors, Typography, Spacing).
-   `src/i18n/`: Interface texts in English (`en.ts`) and Spanish (`es.ts`); add every new text to both. Plan content stored in English (exercise names, day names, prescriptions) is translated when shown, in `content.ts`. The language is picked in Profile.
-   `drizzle/`: SQL migrations, applied on startup. Add new ones to `meta/_journal.json` and `migrations.js`.
-   `docs/planning-consistency.md`: Rules the plan generator follows.
-   `docs/tendon-load.md`: Evidence-based rules for tendon and joint load (return after a break, new exercises, discomfort, holds), with sources; `docs/tendon-load-roadmap.md` is the plan in Spanish.
-   `docs/discomfort-report.md`: The PDF of the discomfort history for a physiotherapist, and the 1–10 discomfort score.
-   `docs/season.md`: Seasons: blocks that follow one another, chained when a block is created, and the season progress on the Plan tab.
-   `docs/gym-reminders.md`: Reminders to get ready and to leave for the gym, from the schedule in Profile (local notifications).
-   `docs/session-check.md`: "Still training?": when a workout left open is asked about and its clock pauses, and how answers are read with the app closed.
-   `docs/measurements.md`: Body measurements with a tape: what is measured, how changes and weekly sets are read, and the reminder.
-   `docs/backup.md`: Exporting, restoring and the daily automatic backup of all data (Profile → Backup).
-   `src/components/NutritionCard.tsx`: Today's totals from Pollo y Arroz, read on the phone through [shared_health_contract](https://github.com/albertocb/shared_health_contract). Needs a native build; in Expo Go it is hidden.
-   `docs/training-days-sharing.md`: The training days EarnBurn shares with Pollo y Arroz through the same library, and how to add more data.
-   `docs/myo-reps.md`: MyoReps sets (activation, mini-sets to a total), their progression and how they are stored.
-   `docs/RELEASING.md`: Building a signed APK and publishing it on GitHub Releases (`npm run release`).
-   `docs/ISSUES.md`: How notes about the app are filed as GitHub issues (in Spanish, for the owner).
-   `docs/ideas.md`: History of ideas for the app (in Spanish). When the owner proposes one, add it; when one is built, postponed or dropped, update its status. No personal data.
-   `plugins/`: Expo config plugins applied when `android/` is generated (release signing, a single React host, nothing of the build computer in the APK).

---
*Built with Expo & Google Antigravity AI & Google Gemini 3 & OpenAI ChatGPT 5.2 & A Human & much ❤️*

## License
MIT. See LICENSE.

