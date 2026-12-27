// Self-check for the step-duration parser. Run: node src/components/common/RecipeAccordion/durations.check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('./durations.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { parseDurations, formatClock } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const cases = {
  'Bake for 25 minutes.': [1500],
  'Simmer 10-15 mins, stirring.': [600],
  'Cook 10 to 12 minutes per side': [600],
  'Roast 1 hour 30 minutes': [5400],
  'Braise for 1 hour and 15 minutes.': [4500],
  'Chill 1 1/2 hours': [5400],
  'Chill 1½ hrs': [5400],
  'Rest for 1.5 hours': [5400],
  'Proof for an hour and a half': [5400],
  'Rest half an hour': [1800],
  'Sear 90 seconds, then bake 20 minutes': [90, 1200],
  'a 20-minute simmer': [1200],
  'Make a second batch at 350 degrees in a 9x13 pan with 2 cups milk': [],
  'Wait a few minutes': [],
  'Cut into 2 m strips': [],
};
for (const [text, expected] of Object.entries(cases)) {
  assert.deepEqual(parseDurations(text).map((d) => d.seconds), expected, text);
}
assert.equal(parseDurations('Roast 1 hour 30 minutes')[0].label, '1 hour 30 minutes');
assert.equal(formatClock(3725), '1:02:05');
assert.equal(formatClock(90), '1:30');
console.log('durations: ok');
