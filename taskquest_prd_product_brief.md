# Product Requirements Document (PRD)
## TaskQuest — Personal Habit & Task Productivity System

---

### 1. Executive Summary & Vision
- **Product Name**: TaskQuest
- **Tagline**: *Plan. Complete. Level Up.*
- **Platform Targets**: Android (Mobile) and Windows (Desktop)
- **Core Purpose**: TaskQuest merges the frictionless execution of a modern personal task manager with lightweight, non-intrusive gamification (XP, streaks, levels, milestone badges, optional photo proof).
- **Core Philosophy**: Extreme simplicity and low cognitive load. Unlike heavy enterprise issue trackers (Jira, Asana, Monday) or overcomplicated RPG gamifiers (Habitica), TaskQuest presents clean, friendly daily routines (studying, fitness, creative work, reading) with immediate one-tap completion and subtle level rewards.

---

### 2. User Personas & Target Audience
- **Primary Persona ("The Self-Improver")**: Individuals balancing daily personal growth, fitness, hobbies, and learning routines who need clear daily structure and positive reinforcement without administrative friction.
- **Key Pain Points Addressed**:
  - Overly complicated productivity tools with too many mandatory fields.
  - Excessive, demotivating game mechanics (punitive HP loss, complicated currency tables, streak multipliers).
  - Lack of accountability for habit completion (solved via simple, optional photo proof).
  - Cluttered dashboards with overwhelming statistics.

---

### 3. Visual & Design Architecture
- **Theme**: Premium Hybrid Dark Theme
- **Color Palette**:
  - `Background`: `#101116` / `#121318`
  - `Surface / Container`: `#191B24` / `#1A1B20`
  - `Elevated Surface`: `#222532` / `#232530`
  - `Primary Accent (Purple)`: `#9275F5`
  - `Success / Level Accent (Green)`: `#55D69A`
  - `Primary Text`: `#F5F5F7`
  - `Secondary Text`: `#A2A4B3`
  - `Borders & Outlines`: `#303341`
- **Typography**: Inter (clean, modern sans-serif with tabular numerics for timestamps, countdowns, and XP counters).
- **Navigation Paradigms**:
  - **Mobile (Android)**: Sticky bottom navigation bar with 4 primary destinations (`Home`, `Schedule`, `Progress`, `Settings`) and an elevated Floating Action Button (FAB) for quick task creation.
  - **Desktop (Windows)**: Compact persistent left sidebar navigation with quick user profile status and primary top-level actions.

---

### 4. Information Architecture & Navigation
TaskQuest enforces strictly **4 core sections**:
1. **Home**: Daily velocity, current level standing, active streak, immediate focus task ("Up Next"), and segmented task list (`Today`, `Upcoming`, `Completed`).
2. **Schedule**: Timeline planning with `Daily`, `Weekly`, and `Monthly` views, time-block groupings (Morning, Afternoon, Evening), and Missed Task resolution.
3. **Progress**: Comprehensive gamification overview (XP progression, streaks, 7-day cadence bar chart, achievement badges, and verified task photo logs).
4. **Settings**: Account preferences, notification protocols, overdue intervals, backup & synchronization controls.

---

### 5. Detailed Feature Specifications

#### 5.1. Home Dashboard
- **Header**:
  - Personalized dynamic greeting (`Good morning, Alex`) with live date format (`Tuesday, Oct 24`).
  - Cloud sync status badge (`Synced` indicator).
  - Quick streak indicator (`14d`).
- **Progression Overview**:
  - Current tier and level badge (`Level 8 • Master Strategist`).
  - Linear XP bar with current progress and threshold (`2,450 / 3,000 XP`, `550 XP to Level 9`).
  - Active momentum streak counter (`14 Days Active`, personal best tracking).
  - Daily completion tracker (`3 of 5 Completed — 60%`).
- **Immediate Objective ("Up Next")**:
  - Highlights the highest priority upcoming task within the next 30 minutes.
  - Countdown timer, XP reward badge, proof indicator, and direct **Start Task** button.
- **Task List & Quick Filters**:
  - Quick filters: `Today`, `Upcoming`, `Completed`.
  - Task item anatomy:
    - One-tap completion checkbox.
    - Title, scheduled time, duration estimate (e.g., `30m`).
    - XP value badge (`+25 XP`).
    - Discreet camera icon for tasks requiring visual proof.
    - Quick actions: Edit (pencil) and Delete (trash).
  - Empty state fallback with motivating illustration and prompt to add tasks.

#### 5.2. Task Creation & Editing Flow
- **Essential Fields (Immediate View)**:
  - Task Name (autofocused).
  - Optional Description / Notes.
  - Date & Scheduled Time selector.
  - Duration picker (e.g., `15m`, `30m`, `45m`, `60m`).
  - Priority Tier: `Low` (+15 XP), `Medium` (+25 XP), `High` (+40 XP).
  - Photo Proof requirement toggle (adds `+10 XP` bonus upon verification).
  - Reminder notification trigger (`At time of event`, `10m before`, `30m before`).
- **Advanced Options (Collapsed by Default)**:
  - Recurrence rules: `None`, `Daily`, `Weekly`, `Monthly`, `Custom`.
  - Overdue pulse interval and quiet hours configuration.
- **Deterministic XP Formula**:
  - Total XP = `Base Priority XP` + `Optional Proof Bonus (+10 XP)`.
  - Zero opaque multipliers or punishing penalties.

#### 5.3. Schedule & Timeline View
- **View Modes**: Daily chronological agenda, Weekly horizontal strip, Monthly calendar overview.
- **Time-Block Segmentation**: Tasks automatically grouped under `Morning (08:00 - 12:00)`, `Afternoon (12:00 - 17:00)`, and `Evening (17:00 - 21:00)`.
- **Missed Task Decision Card**:
  - Automatically identifies uncompleted tasks from prior days.
  - Gives two clear non-judgmental choices: **Reschedule Today** or **Skip Task**.

#### 5.4. Photo Proof Verification Flow
- Tasks tagged with "Photo Proof" prompt the user upon completion to either:
  1. Capture a quick snapshot via camera.
  2. Select an existing photo from the local gallery.
- Simple preview screen with instant **Submit & Claim XP** action.
- Images saved to the user's private local proof log displayed in the Progress section.

#### 5.5. Progress & Achievements
- **Level & XP Architecture**:
  - Total Lifetime XP counter.
  - Current rank and level milestone track.
- **Cadence & Streak Tracking**:
  - 7-day completion bar chart (Monday to Sunday) showing daily task volume.
  - On-time completion discipline rate percentage.
- **Badge Achievements**:
  - Categorized into *Unlocked* and *In-Flight* (e.g., *Early Bird*, *Consistency Champion*, *Proof Master*, *Centurion*).
- **Proof Gallery**:
  - Visual grid of recently completed and verified task photos.

---

### 6. Technical Stack & Implementation Architecture
- **Frontend Framework**: React 18+ with TypeScript.
- **Styling**: Tailwind CSS utility classes mapped to CSS custom design tokens defined in `TaskQuest Design System`.
- **State Management**: Zustand or Redux Toolkit with local persistence (`localStorage` / IndexedDB).
- **Cross-Platform Delivery**:
  - Android: Capacitor.js or React Native bridge.
  - Windows: Electron or Tauri for high-performance lightweight desktop packaging.
- **Accessibility & UX Requirements**:
  - Minimum touch targets of 44x44px across all mobile controls.
  - Strict WCAG AA contrast compliance against `#101116` dark background.
  - Keyboard navigation and shortcut support on Desktop (`Ctrl+K` search, `N` for new task).

---

### 7. Non-Functional Requirements & Guardrails
- **Zero Social Feeds / Multiplayer Clutter**: No public leaderboards, social messaging, or competitive feeds. TaskQuest is strictly a personal focus tool.
- **Offline First**: All actions, timers, and data operations must function flawlessly without an active internet connection, syncing seamlessly when connectivity restores.
- **Performance Budget**: Initial load time < 1.2s; frame rate 60 FPS on standard Android devices.
