type RepairIntent = "keyboard" | "touchpad";
type IntentLabel = RepairIntent | "other";

// Original synthetic examples for a narrow English request-routing model.
const examples: Record<IntentLabel, readonly string[]> = {
  keyboard: [
    "Letters disappear when I type with several keys",
    "I get double characters while typing a sentence",
    "A whole row of keys fails to register",
    "Press the spacebar and it sticks",
    "The space bar repeats spaces when pressed",
    "Typing numbers enters duplicate characters",
    "Loose keys wobble and their letters are worn",
    "Some key presses fail to respond",
    "Several rows of keys stopped responding after a spill",
    "Keystrokes repeat when I press once",
    "The letter keys stay pressed and jam while typing",
    "The arrow keys do not register when pressed",
  ],
  touchpad: [
    "The pointer jumps when I slide a finger across the pad",
    "Dragging with one finger makes the cursor drift",
    "I cannot scroll with two fingers",
    "Tap to click does nothing on the pointing surface",
    "Swiping on the pad freezes the pointer",
    "Pinch gestures fail when I move my fingers",
    "The click surface sticks while the cursor moves",
    "Finger movement over the pad leaves the pointer still",
    "Clicks work but gestures and scrolling are ignored",
    "The pointer freezes while I drag my finger",
    "The built-in pointing surface stopped moving the cursor",
    "My finger moves the cursor but tapping produces two clicks",
  ],
  other: [
    "A wireless mouse makes the pointer drift",
    "My external USB mouse cannot scroll its wheel",
    "The Bluetooth mouse pointer jumps while dragging",
    "The mouse scroll wheel clicks but will not move",
    "The cursor blinks in the terminal while I type commands",
    "Screen brightness fluctuates and the display flickers",
    "The charger is plugged in but the battery will not charge",
    "The fan is loud and the case gets hot",
    "The speaker is silent after playing audio",
    "The laptop will not power on",
    "A drive is full and files will not open",
    "The screen stays black and the power light flashes",
  ],
};

const stopWords = new Set([
  "the", "and", "with", "when", "for", "from", "while", "but", "its", "any", "does", "not", "will", "cannot", "won",
  "makes", "after", "over", "across", "some", "several", "whole", "needs", "need", "stopped", "fails", "work", "working",
]);

function terms(value: string) {
  const tokens = value.slice(0, 320).normalize("NFKC").toLowerCase().match(/\b[a-z]{3,}\b/g) ?? [];
  return new Set(tokens.filter(token => !stopWords.has(token)).map(token => token.slice(0, 4)));
}

function train() {
  const vocabulary = new Set<string>();
  const profiles = (Object.keys(examples) as IntentLabel[]).map(label => {
    const weights = new Map<string, number>();
    for (const example of examples[label]) {
      for (const term of terms(example)) {
        weights.set(term, (weights.get(term) ?? 0) + 1);
        vocabulary.add(term);
      }
    }
    for (const [term, count] of weights) weights.set(term, Math.sqrt(count));
    const magnitude = Math.hypot(...weights.values());
    return { label, weights, magnitude };
  });
  return { profiles, vocabulary };
}

let trained: ReturnType<typeof train> | undefined;

export function suggestRepairIntent(text: string): RepairIntent | null {
  const { profiles, vocabulary } = trained ??= train();
  const known = [...terms(text)].filter(term => vocabulary.has(term));
  if (known.length < 2) return null;

  // Compare the request to the learned class centroids. Support counts are distinct words.
  const scores = profiles.map(profile => {
    let weight = 0;
    let support = 0;
    let repairSupport = 0;
    for (const term of known) {
      const match = profile.weights.get(term) ?? 0;
      weight += match;
      if (!match) continue;
      const rivals = profiles.filter(other => other !== profile && (other.weights.get(term) ?? 0) >= match * 0.8);
      if (!rivals.length) support++;
      if (rivals.every(other => other.label === "other")) repairSupport++;
    }
    return { label: profile.label, support, repairSupport, similarity: weight / (Math.sqrt(known.length) * profile.magnitude) };
  }).sort((a, b) => b.similarity - a.similarity);

  const [winner, runnerUp] = scores;
  if (!winner || !runnerUp || winner.label === "other" || winner.support < 2) return null;
  if (winner.similarity < 0.18 || winner.similarity - runnerUp.similarity < 0.07) return null;
  if (scores.some(item => item.label !== "other" && item !== winner && item.repairSupport >= 2)) return null;
  return winner.label;
}
