# Questions for PID

The open questions of `OPEN-POINTS.md`, reworded for PID and grouped by topic. One Redmine task per topic, created with `node scripts/redmine-questions.mjs`. "OP-nn" is the number in `OPEN-POINTS.md`.
Not included, because they are not questions for PID: OP-49 (icon grid), OP-53 (resolved), OP-54 (our own fix).

Sources: Requirements = Frontend Design Requirements v1.6; Parameter list = Parameterliste-PreSeriesPhase (12); Menu diagram = Menu Structure 2026-09-21.

## Display hardware, browser engine, rotation and touch size

Priority: High

### OP-18 – Which browser engine and version runs the HMI on the device?
- Prototype now: built for Chromium 111 or newer. An older engine needs a different build.
- Source: Requirements §3

### OP-17 – Who turns the picture by 180° for the upside-down mounting: the operating system or the HMI?
- Prototype now: the HMI turns itself. We remove that if the operating system does it.
- Source: Requirements §3.1

### OP-50 – Is 800 × 480 the final display resolution?
- Prototype now: 800 × 480 on 4.3". Earlier material also names 272 × 480 and 480 × 640.
- Source: Requirements §3

### OP-51 – Do you accept larger touch targets than the pixel values in the requirements?
- Background: the requirements ask for 10 mm and 8 mm and equate that with about 60 and 48 px. On this display 60 px is only 7.0 mm and 48 px is 5.6 mm. In our test on the board, only targets of 10 mm and more were hit every time.
- Prototype now: 88 px (10 mm) for main buttons and 68 px (8 mm) for rows.
- Source: Requirements §4

### OP-19 – Who checks the touch targets on the demo display, and with which gloves?
- Prototype now: tested on the board with a bare finger only.
- Source: Requirements §10.1

### OP-71 – Can the QR codes be scanned from the real panel at about 30 cm?
- Prototype now: 248 px wide code; not yet scanned from the panel. Which scanner or phone will service use?
- Source: Requirements §8.11, §8.15

## Parameter list: errors and missing data

Priority: High

### OP-1 – What type do IPAddress (108), SubnetMask (109) and Gateway_Address (110) have?
- Background: the type in the list is "?".
- Prototype now: text in IPv4 form, entered with the number keypad.
- Source: Parameter list, rows 23–25

### OP-2 – Is the SubnetMask (109) default "AA:AA:AA:AA" with a letter keyboard a copy error? (also OP-34)
- Prototype now: default 255.255.255.0 and the same number keypad as 108 and 110.
- Source: Parameter list, row 24

### OP-4 – Which colour is meant for AppAlarm (323)?
- Background: "#fffff" has only five digits.
- Prototype now: the value is ignored; colours come from the design.
- Source: Parameter list

### OP-5 – What is the correct value of HMI_Logo_Selection (608)?
- Background: the list says 502, which is a language option.
- Prototype now: 609 (NOVEXX logo).
- Source: Parameter list

### OP-6 – Should 273 and 274 appear when 269 is 271 OR 272?
- Background: the list joins both conditions with AND, which can never be true.
- Prototype now: OR.
- Source: Parameter list, Show Condition

### OP-7 – When should "Printfunction via CAN-Input" (246) be shown?
- Background: its condition refers to Batch Mode (247), which looks wrong.
- Prototype now: shown when External_Canbus_Enable (238) is on.
- Source: Parameter list, Show Condition

### OP-42 – Is 246 on the Printers screen and on the CAN screen the same setting?
- Prototype now: yes, one value shown in both places.
- Source: Menu diagram

### OP-9 – Are the Sensor_Type options Opt4 to Opt10 (226–232) reserved for later?
- Prototype now: yes, they are hidden from the user.
- Source: Parameter list

### OP-13 – Which countries can be selected for CRA_relevant_Target_Country (729)?
- Background: it is listed as a yes/no value, although a country is a selection.
- Prototype now: display only, visible at level 4.
- Source: Parameter list

### OP-32 – What are the parameters for "Minimum Stop Input Pulse Length" (Stop) and "Option CAN-Bus" (CAN)?
- Background: both rows are marked TBD and have no parameter ID.
- Prototype now: shown as "to be defined" rows.
- Source: Menu diagram

### OP-33 – Which parameter IDs belong to the two planned Rewinder rows?
- Prototype now: shown as planned rows without a value.
- Source: Menu diagram

## Secure Code and access level 4

Priority: High

### OP-69 – How does the Secure Code work in detail?
- Please define: who may request a code, the code format, how long a request stays valid, what level 4 unlocks, and what "self resetting" means.
- Prototype now: 8 digits, tied to the machine and the request, valid for 24 hours and usable once. Level 4 closes by itself, with "Close now", or on restart.
- Source: Requirements §8.15

### OP-11 – Which parameters hold the code limit and the length of a session?
- Prototype now: placeholder parameters 901 (limit, default 3) and 902 (session, default 30 minutes).
- Source: Requirements §8.15

### OP-68 – What does a code limit of 0 mean, and what period does the limit cover?
- Prototype now: 0 means no limit; codes are counted per calendar day.
- Source: Requirements §8.15

### OP-31 – Is level 4 only a temporary Secure Code session, or also a user profile?
- Prototype now: only a temporary session.
- Source: Requirements §4.1

### OP-15 – Who may change the parameters with "write level 4" (619–627)?
- Background: the requirements describe level 4 as reset and create-administrator only.
- Prototype now: locked at level 3, editable during a level 4 session.
- Source: Requirements §4.1; Parameter list

### OP-70 – What exactly does "data erase" delete?
- Prototype now: two choices: logs and error history, or everything (factory reset). The erase itself is logged.
- Source: Requirements §8.15

## Setup wizard: parameters and password step

Priority: High

### OP-27 – Which parameters does the setup wizard ask for, and in which order?
- Prototype now: 14 example parameters. Machine: 600, 500, 700, 701. Display: 601, 612, 613. Network: 105, 108, 110. Labelling: 117, 142, 118, 122.
- Please also mark which ones cannot be skipped.
- Source: Requirements §8.16, §11

### OP-74 – Whose password does the wizard reset, and is it asked again when the wizard is started from Service?
- Prototype now: at first start, the first active level 3 account; from Service, the logged-in level 3 user, who must set a new password again.
- Source: Requirements §8.16

## Texts, help texts and German review

Priority: High

### OP-26 – Will you deliver the missing text resources, and which ID range may we use for the HMI's own texts?
- Background: many parameters have no TextResID, and buttons and messages have no ID range yet.
- Prototype now: our own keys where no ID exists.
- Source: Requirements §11; Parameter list, TextResID

### OP-28 – Who delivers the help texts, and in which languages?
- Prototype now: placeholder texts of realistic length (40 and 600 characters).
- Source: Requirements §7.1, §11

### OP-75 – Can you review the German texts, or deliver your own?
- Background: 330 German parameter names, options and texts were missing in the parameter list. We wrote drafts, for example "Encoder-Nachführung".
- Prototype now: uses our drafts. We can send them as a list.
- Source: Parameter list

### OP-73 – Should the search cover English names only or the translated names too, and should it offer recently used parameters?
- Prototype now: searches English and German; shows nothing before typing.
- Source: Requirements §8.12

## Login, users and passwords

Priority: Normal

### OP-14 – How does a user log in?
- Prototype now: choose a profile from a list, then enter the password. After start and automatic log-off the device is at level 0.
- Source: Requirements §4.1

### OP-29 – What are the unit and the default of the automatic log-off time?
- Prototype now: minutes, default 10, set per user.
- Source: Requirements §8.13

### OP-61 – How will the device store passwords?
- Background: we understand that the CRA requires passwords to be stored as a hash. Please confirm.
- Prototype now: example passwords in plain text, for the prototype only.
- Source: Requirements §8.13

### OP-62 – What happens at the first login when a password change is required (618)?
- Prototype now: new accounts are marked, but the login does not ask for a new password yet.
- Source: Parameter list, 618

### OP-63 – How many users are allowed, and what are the rules for user names?
- Prototype now: no limit; 3–24 characters, letters, digits and . _ - only. A name stays taken when its account is disabled.
- Source: Requirements §8.13

### OP-64 – When does a temporary language end?
- Prototype now: at log-out and on restart; stand-by keeps it.
- Source: Requirements §8.14

### OP-65 – Should the HMI switch to the user's own language at login?
- Prototype now: the language is saved per user but not applied at login.
- Source: Requirements §8.13

### OP-66 – What do the black list and white list of parameters do exactly?
- Prototype now: lists are saved per user but have no effect yet.
- Source: Requirements §8.14

### OP-45 – How should parameters be added to the black and white lists?
- Prototype now: by typing the parameter ID. A selection list could follow with the web server.
- Source: Requirements §8.14

### OP-67 – May a level 3 administrator change other level 3 accounts?
- Prototype now: only during a level 4 session. Nobody can change their own level.
- Source: Requirements §8.14

## Formats, backup and firmware update

Priority: Normal

### OP-22 – What exactly does a format contain?
- Prototype now: all parameters marked "Format relevant" in the parameter list.
- Source: Requirements §8.1; Parameter list

### OP-21 – Where are formats stored: in the device, on USB, or both?
- Prototype now: in the device. USB is used only through Load/Store Backup.
- Source: Requirements §8.9

### OP-23 – Is loading a format blocked while the machine runs?
- Prototype now: yes, with a message.
- Source: Requirements §8.1

### OP-38 – Is "Formats" the final name, without "Recipes"?
- Prototype now: "Formats" everywhere.
- Source: Menu diagram

### OP-57 – What do a backup file and a format file contain, and which file extensions do they use?
- Prototype now: a backup holds all editable parameters and formats (.bak); a format file holds the format-relevant parameters (.fmt). Users, logs and calibration are not included.
- Source: Requirements §8.9

### OP-48 – Is this backup name correct: Jakobs-XLS-224_SN1043_2026-11-10?
- Prototype now: device, serial number and date, separated by "_"; spaces in the device name become "-".
- Source: Requirements §8.9

### OP-58 – Should backups also be saved in the device?
- Background: the requirements mention internal storage; the menu data names only USB.
- Prototype now: USB only.
- Source: Requirements §8.9

### OP-59 – Should a firmware update be refused while the machine runs, or should it stop the machine?
- Prototype now: refused while running.
- Source: Requirements §8.10

### OP-60 – How are firmware files named, and how can the HMI read their version and signature before installing?
- Prototype now: the version comes from the file name (for example _v0.02); the signature is checked as the first step of the installation.
- Source: Requirements §8.10

## Machine types, option cards and IO layout

Priority: Normal

### OP-41 – Which screens depend on the machine type?
- Prototype now: only Rewinder and Bus and Network Card.
- Source: Menu diagram

### OP-24 – Is the Rewinder only for the D-Series, enabled by the crypto chip, and what does its screen contain?
- Prototype now: hidden on other machines; placeholder content.
- Source: Menu diagram

### OP-25 – Which bus and network cards exist, and what does each screen contain?
- Prototype now: a disabled tile; its name is meant to come from the detected card.
- Source: Menu diagram

### OP-39 – Which options should the status bar show as icons?
- Prototype now: network, CAN, web server and option card.
- Source: Requirements §5.4

### OP-30 – How many inputs and outputs does each machine type have, and what is the pin assignment?
- Prototype now: example data with one MIO card group and one "further IO" group.
- Source: Requirements §8.5

## Controls, dialogs, stand-by and quicklinks

Priority: Normal

### OP-20 – Can you send your suggestion for the design of the dialogs (CE)?
- Prototype now: our own design, based on the first draft.
- Source: Requirements §11

### OP-52 – In portrait, may an editor cover the whole screen area?
- Background: the requirements ask that the editor does not cover the edited field.
- Prototype now: a full page with the parameter name as title and the value on the page.
- Source: Requirements §7.2

### OP-3 – Do you agree with a dedicated picker for time (700) and date (701)? (also OP-35)
- Background: the list has them as text with a number keypad, and the requirements name no date or time control.
- Prototype now: a picker with steps for each part and a "Now" button; seconds cannot be edited.
- Source: Requirements §7.2; Parameter list, rows 303–304

### OP-8 – Which parameters should use a slider?
- Prototype now: 122, 123, 130, 297 and 613.
- Source: Requirements §7.2

### OP-16 – What should the stand-by screen show, and how does the device wake up? (also OP-40)
- Prototype now: a dimmed screen with the logo after the time set in 613; a touch wakes it.
- Source: Requirements §5.4; Parameter list, 613

### OP-37 – How should a user choose the four quicklinks (614–617)?
- Prototype now: from a list of favourites and a search.
- Source: Requirements §6.2; Parameter list

### OP-36 – Should HMI_Dark_Mode (612) switch the whole HMI between dark and light?
- Prototype now: yes, immediately.
- Source: Requirements §5.2; Parameter list, 612

## Diagnosis, IO test, speed test and error history

Priority: Normal

### OP-10 – Which parameter switches diagnosis recording on and off, and is one switch on the log screen enough? (also OP-43)
- Prototype now: placeholder parameter 900, switched on the Diagnosis Logs screen. Visible from level 2, changed at level 3.
- Source: Requirements §8.6

### OP-44 – Who may force outputs in the IO test, and what exactly does forcing do?
- Prototype now: level 3 only, outputs only. Forcing sets the output high; switching it off releases it.
- Source: Requirements §8.5

### OP-46 – Is one update per second right for the speed test?
- Prototype now: yes, once per second.
- Source: Requirements §8.4

### OP-47 – Which severity levels do errors have, and can you send the error list of the firmware?
- Prototype now: high (red), medium (amber) and low (grey), with example errors.
- Source: Requirements §8.7

## Service reporting and reporting QR

Priority: Normal

### OP-55 – Which is the fourth "since last service" counter?
- Background: the requirements name four counters to reset; the parameter list has three.
- Prototype now: resets 719 (distance), 720 (time) and 721 (labels).
- Source: Requirements §8.8

### OP-56 – Which unit does Counter_Days_from_last_service (720) have?
- Background: the name says days, but the value 612.5 looks like hours or minutes.
- Prototype now: a number without a unit, counted in minutes.
- Source: Parameter list, 720

### OP-12 – What is the web address behind the reporting QR code, and which data may it contain?
- Prototype now: placeholder parameter 906 with an example address holding serial number, machine type and firmware version; editable at level 3.
- Source: Requirements §8.11

### OP-72 – What should the reporting QR screen show when no serial number is set?
- Prototype now: no code, and a note naming the missing field.
- Source: Requirements §8.11
