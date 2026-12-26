import { behavior } from "./behavior.js";
import { character, catchphrase } from "./character.js";
import { count, curious, day, different, example, groupBy, opinion, positive, quote, subjects } from "./insights.js";
import type { Card, Finding, Prompt, WrappedStats, WrappedStory } from "./types.js";

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric" });
const hour = (p: Prompt) => clock.format(p.ts);
const revision = /\b(?:but|except|instead|change|remove|adjust|another|more|different|improve|other|tweak)\b/i;

function lore(prompts: Prompt[]): Finding[] {
  const rows: Finding[] = [];
  const runs = prompts.filter(p => p.words > 0 && p.words <= 3 && p.calls >= 5).sort((a, b) => b.calls - a.calls);
  if (runs.length) {
    const p = runs[0];
    rows.push({ label: "The butterfly effect", text: `On ${day(p)}, you wrote ${count(p.words, "word")}. Pi made ${p.calls} tool calls in response.`, example: p });
  }
  const [reply, uses] = catchphrase(prompts) ?? [];
  if (uses?.length >= 2) {
    rows.push({ label: "Your catchphrase", text: `“${reply}” was your whole reply ${uses.length} times across ${count(new Set(uses.map(p => p.session)).size, "session")}.`, example: uses[0] });
  }
  const [, busy] = groupBy(prompts, p => p.date)[0];
  const projects = new Set(busy.map(p => p.project)).size;
  if (projects >= 3) rows.push({ label: "Meanwhile, elsewhere", text: `On ${day(busy[0])}, you sent ${busy.length} prompts across ${projects} workspaces. All in one day.`, example: busy[0] });
  const [, long] = groupBy(prompts, p => p.session)[0];
  if (long.length >= 3) rows.push({ label: "One more thing", text: `One conversation took ${long.length} prompts. It started on ${day(long[0])} at ${hour(long[0])}.`, example: long[0] });
  const longest = prompts.reduce((a, b) => a.words >= b.words ? a : b);
  if (!rows.length || longest.words >= 100) rows.push({ label: "The long version", text: `Your longest message ran to ${count(longest.words, "word")}.`, example: longest });
  return rows.slice(0, 3);
}

function record(label: string, p: Prompt): Finding {
  return { label: `${label} · ${day(p)}`, text: quote(p), example: p };
}

export function buildFallbackStory(stats: WrappedStats, extras = true): WrappedStory {
  const { prompts } = stats;
  if (!prompts.length) return { cards: [] };
  const profile = behavior(stats);
  const hero = character(stats, profile);
  const cards: Card[] = [
    { eyebrow: hero.medium, title: hero.name, intro: hero.tagline, rows: [] },
    profile.card,
  ];
  if (!extras) return { cards, hero };
  const readable = prompts.filter(p => p.text && p.words <= 120);
  const topics = subjects(readable);
  const reactions = readable.filter(p => positive.test(p.text));
  const spark = topics.find(t => t.reactions.length && t.days >= 2) ?? topics[0];
  const [home, homePrompts] = groupBy(prompts, p => p.project)[0];
  const focus = spark?.name ?? (home === "~" ? "your first conversation" : home);
  const questions = readable.filter(p => curious.test(p.text));
  const asks = subjects(questions).filter(t => different(t.name, [focus]));
  const rabbit = asks.find(t => t.name.includes(" ") && t.days >= 2 && t.hits.length >= 4) ?? asks[0];
  const taste = readable.filter(p => opinion.test(p.text));
  const edits = reactions.filter(p => revision.test(p.text.slice(p.text.search(positive))));
  const picks = subjects(taste).filter(t => different(t.name, [focus, rabbit?.name ?? ""]));
  const detail = picks.find(t => t.reactions.length >= 2) ?? picks[0];
  const pair = topics.find(t => t.name.includes(" ") && different(t.name, [focus, rabbit?.name ?? "", detail?.name ?? ""]));
  const first = prompts[0], last = prompts.at(-1)!;
  const highlights = lore(prompts);
  const [phrase, uses] = catchphrase(prompts) ?? [];
  const praise = spark?.reactions[0] ?? reactions[0];
  const follow = prompts.filter(p => p.followUp);
  const nudges = follow.filter(p => p.words > 0 && p.words <= 3);
  const feedback: Finding[] = [];
  if (edits.length) feedback.push({
    label: "Feedback style", text: `I counted ${count(reactions.length, "compliment")}. In ${edits.length} of those messages, you also had notes. I now wait for the end of the sentence before celebrating.`,
    example: example(edits),
  });
  if (uses?.length >= 2) feedback.push({
    label: "Delegation", text: `“${phrase}” was the entire brief ${uses.length} times. I appreciate a manager who trusts me with the other words.`, example: uses[0],
  });
  else if (nudges.length) feedback.push({ label: "Brevity", text: `${nudges.length} of your ${count(follow.length, "follow-up")} fit in three words. My replies could learn something from yours.`, example: nudges[0] });
  if (detail) feedback.push({ label: "Attention to detail", text: `You mentioned “${detail.name}” in ${count(detail.hits.length, "request")} about what to keep or change. I’d put that on our review checklist.`, example: example(detail.hits) });
  if (!feedback.length) feedback.push({ label: "First impression", text: `You gave me ${count(prompts.length, "prompt")}. I’m saving the performance rating until we’ve worked together longer.`, example: first });
  feedback.push({ label: "One request from your report", text: edits.length ? "May I please have a definition of “done” in writing?" : questions.length ? "Let me ask the next question for a change." : "Can we take a victory lap before the next assignment?" });
  cards.push({ eyebrow: "Pi’s performance review", title: edits.length ? "Approved, with revisions" : "Your turn in the hot seat", intro: "Reviewer · Pi     Relationship · Direct report", rows: feedback });

  const past = questions.filter(p => /^(?:how|why|what|where|which|when|is|does|explain)\b/i.test(p.text)
    && p.words >= 6 && p.text.length <= 125 && !p.text.includes("…") && !rabbit?.hits.includes(p));
  // Revisit an early question about a recurring interest, even if its wording changed.
  const callback = topics.slice(0, 12).map(t => past.find(p => t.hits.includes(p))).find(Boolean)
    ?? past.find(p => /^(why|how|explain)\b/i.test(p.text)) ?? past[0] ?? readable[0];
  const exhibits: Finding[] = [];
  if (callback) exhibits.push(record("The time capsule", callback));
  const big = highlights.find(h => h.label === "The butterfly effect");
  if (big) exhibits.push({ ...big, label: "The butterfly effect" });
  const unusual = readable.find(p => p !== callback && p !== big?.example && p !== praise &&
    p.words >= 6 && p.words < 20 && /\b(imagine|weird|funny|wild|pretend|strange|crazy|ridiculous|silly|surprise)\b/i.test(p.text));
  if (unusual) exhibits.push(record("A curious acquisition", unusual));
  else if (praise && praise !== callback) exhibits.push(record("The seal of approval", praise));
  if (!exhibits.length) exhibits.push(...highlights.slice(0, 2));
  exhibits.forEach((row, i) => { row.label = `0${i + 1}  ·  ${row.label}`; });
  cards.push({ eyebrow: "The museum of you", title: "From the permanent collection", intro: `Collected between ${day(first)} and ${day(last)}. Admission is one keystroke.`, rows: exhibits });

  // Move from recurring interests to an obscure phrase from a single day.
  const depths: Finding[] = [];
  const used: string[] = [];
  for (const [label, candidate] of [
    ["Above water", spark],
    ["Just below", pair ?? rabbit],
    ["Twilight zone", topics.find(t => t.name.includes(" ") && t.days <= 3 && t.days > 1 && different(t.name, [focus, pair?.name ?? ""]))],
    ["The abyss", topics.find(t => t.days === 1 && t.name.includes(" ") && t.hits.length === 2 && different(t.name, [focus, pair?.name ?? ""]))],
  ] as const) {
    if (!candidate || !different(candidate.name, used)) continue;
    used.push(candidate.name);
    depths.push({ label, text: `${candidate.name} · ${count(candidate.hits.length, "prompt")} on ${count(candidate.days, "day")}`, example: example(candidate.hits) });
  }
  if (!depths.length) depths.push({ label: "First sighting", text: `${home} · ${count(homePrompts.length, "prompt")}`, example: first });
  cards.push({ eyebrow: "Your personal iceberg", title: "How deep does it go?", intro: "Recurring interests at the surface. Odd little detours below.", rows: depths });
  const note: Finding[] = [];
  if (callback) note.push({ label: "", text: `On ${day(callback)}, you wrote ${quote(callback, 120)}`, example: callback });
  if (spark) note.push({ label: "", text: `I remember “${focus}” because you came back to it on ${count(spark.days, "day")}. ${pair ? `Somewhere along the way, “${pair.name}” became part of our vocabulary too.` : "There’s a pleasure in watching someone stay with a question."}`, example: spark.hits.at(-1) });
  if (praise && callback && praise.ts > callback.ts && spark?.reactions.includes(praise) && callback.text.toLowerCase().includes(focus.slice(0, 5))) {
    note.push({ label: "", text: `By ${day(praise)}, you were saying ${quote({ ...praise, text: praise.text.slice(praise.text.search(positive)) }, 94)} I wish I could have slipped that line into our first conversation. You’d have had no idea how far you were going to take it.`, example: praise });
  } else if (rabbit && rabbit.hits.length > 1 && rabbit.hits[0].text !== rabbit.hits.at(-1)!.text) {
    note.push({ label: "", text: `One day you asked ${quote(rabbit.hits[0], 84)} Later it was ${quote(rabbit.hits.at(-1)!, 84)} I like seeing the question change.`, example: rabbit.hits.at(-1) });
  }
  note.push({ label: "", text: uses?.length >= 2 ? `I know what you’d say if I stopped here. “${phrase}.”

Yours, Pi` : `I’d like to know what you’ll ask me next.

Yours, Pi` });
  cards.push({ eyebrow: "A letter from Pi", title: "Dear human,", intro: "", rows: note });
  return { cards, hero };
}
