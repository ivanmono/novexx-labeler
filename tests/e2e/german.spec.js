import { test, expect } from '@playwright/test';
import { open, hideDev } from './helpers.js';
import { landscapeWalk, chunk } from './layout.js';
import { STATES as PHASE12 } from './phase12-states.js';
import { STATES as PHASE3 } from './phase3-states.js';

// P4-03, P4-11: every screen loses no content — nothing cut off, spilled, off-screen or covered.
// German in portrait and landscape LH (RH and the 180° variants share its layout, see P4-02a/b),
// English in portrait and portrait turned 180° (docx §3.1); the P4-02 walks cover English in
// landscape. One screenshot per state for review.
const STATES = [...PHASE12, ...PHASE3];
const WALKS = [
  { project: 'portrait', orientation: 'portrait', lang: 'de' },
  { project: 'landscape', orientation: 'landscape-lh', lang: 'de' },
  { project: 'portrait', orientation: 'portrait', lang: 'en' },
  { project: 'portrait', orientation: 'portrait-flipped', lang: 'en' },
];
const PARTS = 5;
test.use({ trace: 'off' }); // the findings and screenshots say it all; tracing doubles the run time

for (const { project, orientation, lang } of WALKS)
  for (let i = 0; i < PARTS; i++)
    test(`${lang} ${orientation}: every screen loses no content (${i + 1}/${PARTS})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== project, `${orientation} needs the ${project} viewport`);
      test.setTimeout(240_000);
      const report = await landscapeWalk(page, testInfo, chunk(STATES, i, PARTS), { open, hideDev, orientations: [orientation], lang });
      const failing = Object.fromEntries(Object.entries(report).filter(([, v]) => !Array.isArray(v) || v.length));
      expect(failing).toEqual({});
    });
