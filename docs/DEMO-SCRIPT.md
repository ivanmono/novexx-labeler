# Demo script — four flows (≈ 15 min)

Checked click by click on 2026-11-30 against the app as of commit 291c48e.

## Before you start

- Run the app: `npx vite --host --port 5174`, then open http://localhost:5174 (or the board / LAN address).
- Browser window **480 × 800** (DevTools device toolbar → custom 480 × 800). You only change it to **800 × 480** in flow 4.
- **Reset to delivery state:** open the dev panel (small **DEV** tab on the right edge, or Ctrl+Shift+D) → **factory reset** → OK. The HMI restarts into the setup wizard. Close the dev panel.
- You need the dev panel once more in flow 3 (to cause an alarm). Otherwise keep it closed.

| User | Level | Password |
|---|---|---|
| m.mustermann | L3 Administrator | `1234` (delivery) — you change it in flow 1 to **`abC1!9`** |
| s.operator | L1 Operator | `1111` |
| a.supervisor | L2 Supervisor | `2222` |
| service.pid | L3 Administrator | `3333` |

Every touch that moves the machine asks first. Mention this once and point it out each time it happens.

---

## Flow 1 — First start: setup wizard to production (≈ 3 min)

*Message: a new machine can't run with the delivery password, and the operator is guided step by step.*

1. The HMI shows the start-up screen, then **Setup wizard · Step 1 of 5**: "Delivery password of m.mustermann".
   - Point out: there is no way around this step (Back and Menu don't leave it).
2. Tap **123** (switches the keyboard to numbers), type `1234`, tap **✓**.
3. "New password" with the rule chips (6+ characters, a–z, A–Z, 0–9, Symbol). Type **`abC1!9`** slowly and watch the chips turn green:
   - `a` `b` → a–z is met
   - **⇧** `C` → A–Z
   - **123** `1` `!` `9` → 0–9, Symbol, 6+
   - Tap **✓**.
4. "Repeat the new password": type `abC1!9` again, then **✓**. A toast says "Logged in as m.mustermann".
5. **Step 2 Machine** (20 %): Device Name, Language, Time, Date. Point out that this step is required: there is no Skip. Tap **Next**.
6. **Step 3 Display** and **Step 4 Network** have a **Skip** button ("leave it for later if the network is not ready"). Tap **Next** twice.
7. **Step 5 Labelling**: tap **Next**.
8. **Summary** (100 %): "Level-3 password: CHANGED", each step marked DONE or CONFIRMED. Tap **Finish**.
9. Home appears with the toast "Setup finished", L3 m.mustermann is logged in.
10. Tap the big **▶** → dialog "Start the machine? The labeller will move." → **Start**. The status says *Running* and the ring glows green. Tap it again → *Pause* (no question when stopping).

---

## Flow 2 — Operator vs. administrator: one parameter, safely (≈ 3 min)

*Message: everyone sees only what they may change; actions that move the machine are guarded; every change is visible later.*

1. Tap the user badge (bottom middle) → **Log out** → confirm **Log out**. The badge shows **L0** "Not logged in".
2. **Menu → Settings → Label**: "Nothing to show". At L0, the label settings aren't even visible.
3. Tap the badge → **Log in** list → **s.operator** → the keypad opens in numbers → `1111` → **✓**. Toast "Logged in as s.operator"; you return to the Label list.
4. Point out the **lock icons**: tap **Stop delay** (locked) → toast "Needs access level 2". Operators can't change it.
5. Tap **Label Length** (80 mm) → editor page: "MIN 5 · MAX 2,000 · DEFAULT 100".
   - Optional: tap **C**, type `3`, **✓** → "Enter a value between 5 and 2,000 mm"; the value isn't taken.
   - Tap **C**, type `95`, then **✓**. The row shows **95 mm** with a small dot (changed from default).
6. Tap the **?** next to Label Length → help with range, default and access levels → **Add to favourites** → **OK**.
7. Tap **Button: Teach Label Length** → "The machine feeds a few labels and measures their length… Keep hands clear. Continue?" → **Start**. Toast "Label length taught · 82.4 mm"; Label Length now shows the measured value.
8. Safety check: on Home, start the machine (▶ → Start). Go back to Label and tap **Teach** again → toast **"Not possible while the machine is running"**. Pause the machine again.
9. **Menu → Settings → Favourites**: Label Length is there, with its screen ("Stop · Label").
10. **Menu → Service → User modified Parameters**: "N parameters differ from their default": Label Length with its default, next to the network values. Tap one to jump to it.

---

## Flow 3 — Service technician: diagnose, test, report (≈ 4 min)

*Message: the service work happens on the panel, simulated hardware included, and it leaves a trail.*

1. Log in as **m.mustermann** (`abC1!9`, or `1234` if you skipped flow 1).
2. On Home, start the machine (▶ → Start).
3. Open the dev panel → **alarm** → close the panel. Status bar: **Alarm**; Home shows a red "1 error · SHOW" banner.
4. Tap **SHOW** → "Errors and warnings: E-114 · High · Label roll empty" → **Reset alarm**. Status back to *Ready*.
5. **Menu → Service → Diagnostic Function → Error History**: E-114 on top, with time and **who was logged in**. Tap it → the full text: cause, what to do, user. Mention the search field (ID or text).
6. **Menu → Service → Tests → IO-Test**: live pin states ("updated every second"), filter All / MIO card / CPU board.
   - Tap the **Force** switch on **X2.1 Printer start** → "Force outputs? A forced output switches real hardware… back to normal after 60 s" → **Force**.
   - The row says "FORCED · 60 S", and the bottom says "1 output forced" → tap **All outputs back to normal**.
7. **Back → Speed Test**: live m/min and Hz from the encoder → **Run speed test** → "The labeller runs at the set speed for 5 seconds" → **Run**. "Measuring… 0 of 5 s" with a Stop button; after 5 s the result shows "Time to next label ≈ 160 ms" and "Rated product rate ≈ 370 pcs/min".
8. **Menu → Service → Reporting**: distance, time and labels since the last service. Tap the comment field; the keyboard starts with capitals. Type a short note (e.g. "New roll"), then tap **✓** and **Commit report** → confirm. The counters reset to 0 and the screen shows "Last report <date> · L3 · m.mustermann".
9. **Menu → Help/Contact/Links → Reporting QR**: a phone-scannable QR code that opens the PID report form with serial, type and firmware already filled in. It is marked "Preview".

---

## Flow 4 — Secure Code, then theme, orientation and language live (≈ 3 min)

*Message: PID can open level 4 remotely without a master password; the same HMI adapts to light, landscape and German instantly.*

1. Log out (badge → Log out). **Menu → Users & Authentication**: most tiles are locked at L0; **Secure Code** is open.
2. **Secure Code** → "What Secure Access is for" + "No elevated access open".
3. **1 Request a code** → "Requests are limited: 3 of 3 left today" → **Request**.
4. The request screen shows a **QR code** and the request number (e.g. C0BB-8F3D): scan, send, get an 8-digit code back.
   - **Note the 8-digit code** in the grey line at the bottom ("PROTOTYPE: PID service would answer …"). It stands in for PID's reply and is different for every request, and the next screen doesn't show it.
5. **Enter the code** → numeric keypad.
   - Optional: type a wrong code (`12345678`, **✓**) → "This code does not match a request from this machine".
   - Then type the right code → **✓**.
   - L4 opens: toast and status bar "Elevated access until hh:mm" (30 min), and the badge is **L4 · Secure access**. Point out "Closes by itself; every step is logged" and **Close now**.
6. **Menu → Users & Authentication**: the L4-only tile **Country Settings** appears.
7. **Menu → Settings → HMI**:
   - Tap **Dark Mode** → the whole HMI switches to the **light theme** at once.
   - Resize the browser window to **800 × 480**. Tap **Orientation** → **Landscape RH**. The status rail and navigation rail move to the sides.
   - Optional: **Landscape RH UpsideDown** → the whole screen turns 180° for panels mounted upside down. Switch back.
   - Tap **Language** → **Language German**. Everything is German instantly ("Sprache", "ZURÜCK", "MENÜ"), long words still fit.
8. Close: "Every screen is checked automatically in dark and light, portrait, both landscapes and 180°, English and German."

---

## After the demo

Dev panel → **factory reset** brings everything back (English, dark, portrait, the setup wizard).

## If something goes wrong

| Symptom | Fix |
|---|---|
| Logged out in the middle of a flow | Auto log-off: operator after 5 min, m.mustermann after 10 min. Log in again; you land where you were. |
| Wizard password not accepted | `1234` is the delivery password. After flow 1 it is `abC1!9`. Factory reset brings back `1234`. |
| Machine won't start | Check the status bar: if it says Alarm, open SHOW → Reset alarm first. |
| Landscape looks squeezed | The app only changes its layout, not the window: resize to 800 × 480. |
| "3 of 3 requests left" became 0 | Factory reset (requests are limited per day). |
