# Microsoft Store submission: Kata by Seventh Axis

Copy each block into the field it's named after in Partner Center. Package: `release/Kata-0.1.0.appx` (`npm run dist:store`).

## Pricing and availability

- **Markets:** all markets, or Malaysia first if you prefer.
- **Visibility:** public.
- **Price:** free. Kata is billed per cell under the customer's agreement with Seventh Axis, outside the Store; the app needs a Kata account.

## Properties

- **Category:** Business. **Subcategory:** none.
- **Privacy policy URL:** https://seventh-axis.vercel.app/kata-privacy
- **Website:** https://seventh-axis.vercel.app
- **Support contact info:** https://seventh-axis.vercel.app/contact
- **Product declarations:** tick *This app depends on non-Microsoft drivers or NTs*: **no**. *This app has been tested to meet accessibility guidelines*: leave unticked unless tested. *Customers can install this app to alternate drives*: yes.
- **System requirements:** Windows 10 version 1809 or later, 64-bit. Recommended: a GPU for the 3D view, 8 GB of memory, an internet connection to sign in and to plan.

## Age ratings (IARC questionnaire)

Category: **Productivity / utility, not a game.** Answer no to violence, sexual content, gambling, drugs and profanity. Users can't talk to each other publicly. It does share the user's location: **no**. Digital purchases: **no**. Expected rating: 3+ / Everyone.

## Submission options: restricted capability

**runFullTrust** justification:

> Kata for Windows is a desktop (Win32) app built with Electron and packaged as MSIX. It needs full trust to run its own window and system tray icon, keep the user's workspace in its data folder so it opens offline, and run a local server bound to 127.0.0.1 that lets the user's own Claude client on the same PC show work in Kata. It doesn't install drivers or services and doesn't change system settings.

## Store listing (English)

### Description

```
Kata lets AI program your Universal Robots arm, safely.

Say the task in plain words, in English, Bahasa Malaysia or Chinese: "Stack the red boxes on pallet A, three high." Kata's AI writes the program and tests it in our sandbox, a digital copy of your cell, checking reach, joint limits, collisions, payload, fit and fragile parts before you see it. Then Seventh Axis reviews and approves every program within 10 minutes, at any hour. If a program we approved goes wrong because of Kata, we're liable, as set out in your service agreement.

Kata for Windows is the full Kata app on your PC:
- The Studio: plan in plain words and watch every move in a 3D twin of your cell.
- Programs, approvals, robots, cells, runs and your team, in one window.
- Your workspace kept on the PC, so cells, programs and runs open without a connection.
- Claude on the same PC can show you its work in Kata while you watch. It can't approve a program or move a robot.

Kata supports the whole Universal Robots range: UR3e, UR5e, UR10e, UR16e, UR20 and UR30. Other robots are coming.

You need a Kata account to sign in. During onboarding, Seventh Axis builds the digital copy of your cell; after that you can change it yourself. Pricing: RM100 per cell, per month. To start, visit seventh-axis.vercel.app.

Kata isn't a safety function. Your cell's guarding, emergency stops and the controller's safety configuration keep people safe.
```

### What's new in this version

```
The first release of Kata for Windows.
```

### Product features (one per line in Partner Center)

```
Program Universal Robots arms in plain English, Bahasa Malaysia or Chinese
Every program tested in Kata's sandbox, a digital copy of your cell
Seventh Axis approves every program within 10 minutes, at any hour
3D digital twin with reach, collision, payload and fragile-part checks
Workspace kept on the PC, so it opens offline
Supports the whole UR range, UR3e to UR30
Works with Claude: plan and test programs from a conversation
```

### Short description

```
Let AI program your Universal Robots arm, safely: tested in a digital copy of your cell, approved by Seventh Axis.
```

### Search terms (up to 7)

```
robot programming, Universal Robots, URScript, cobot, digital twin, palletising, Kata
```

### Screenshots (Desktop, 1920 × 1080)

1. `store/1-studio.png`: *The Studio: say the task, watch every move in a 3D twin of your cell.*
2. `store/2-cell-from-above.png`: *Your cell from above, with the arm's reach and every station labelled.*
3. `store/3-sign-in.png`: *Sign in with your Kata account.*

These are captures of Kata's public demo cell. Screenshots from your own signed-in workspace (a program with its checks, the Approvals page) would show more; replace them when you have some.

### Store logos

Partner Center can use the package's own tiles (`build/appx/`). Optional: a 300 × 300 square logo; use the Kata mark on #0b0d12.

### Copyright and trademark info

```
© 2026 Seventh Axis
```

### Developed by

```
Seventh Axis
```
