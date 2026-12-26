import { groupBy, count } from "./insights.js";
import type { Card, Prompt, WrappedStats } from "./types.js";

// Linguistic cues, never topic keywords, directory names, tools or model output.
const inquiry = /\b(?:why|how (?:do|did|can|would|does|is|are)|what (?:is|are|if|does|would|do|causes)|explain|compare|alternatives?|trade[ -]?offs?|difference between|walk me through|teach me)\b/i;
const constraint = /\b(?:only|exactly|must|keep|without|avoid|never|except|instead of|do not|don['’]?t|at (?:most|least)|no more than|unchanged|preserve|make sure|limit to|strictly|specific(?:ally)?)\b|\b\d+\s*(?:px|words?|lines?|seconds?|minutes?|chars?|items?)\b/i;
const context = /\b(?:because|so that|in order to|for (?:example|instance)|such as|the (?:goal|idea|reason|point|purpose|problem) is|what i (?:want|mean|need)|i['’]?m (?:trying|looking|working)|i am (?:trying|looking|working)|i want to|i need to|e\.g\.|should (?:look|feel|behave)|supposed to|this way|think of|similar to|rather than)\b/i;
const revision = /\b(?:instead|actually|change|adjust|tweak|remove|replace|revert|undo|rewrite|revise|refine|try again|another|keep|more like|less|too (?:much|little|big|small)|i (?:don['’]?t like|prefer|meant)|make it|but|still)\b/i;
const check = /\b(?:verify|validate|test|confirm|double[ -]?check|make sure|prove|show me|preview|compare|check (?:it|if|that)|run it)\b/i;
const go = /^(?:yes|ok|okay|go ahead|do it|continue|keep going|proceed|ship it|go on)[.!]*$/i;

export function behavior(stats: WrappedStats) {
  const readable = stats.prompts.filter(p => p.text);
  const groups = groupBy(readable, p => p.session).map(([, ps]) => ps);
  const n = groups.length;
  const has = (p: Prompt, re: RegExp) => re.test(p.text);
  const asks = (p: Prompt) => has(p, inquiry);
  const limits = (p: Prompt) => has(p, constraint);
  const explains = (p: Prompt) => has(p, context);
  const revises = (p: Prompt) => p.followUp && has(p, revision);
  const signals = [
    ["Curiosity", asks, "Questions about how or why, comparisons and explanations"],
    ["Precision", limits, "Explicit constraints, exclusions or limits"],
    ["Articulation", explains, "A stated goal, rationale, analogy or example"],
    ["Iteration", revises, "A follow-up asking for a change"],
  ] as const;
  const attributes = signals.map(([name, match, meaning]) => {
    const hits = groups.filter(g => g.some(match)).length;
    return { name, value: n ? Math.round(100 * hits / n) : 0, hits, meaning };
  });
  const [q,p,a,i] = attributes.map(v=>v.hits);
  const revisions = groups.filter(g=>g.some(revises));
  const late = groups.filter(g=>!g[0].followUp && !limits(g[0]) && g.slice(1).some(limits));
  const clear = groups.filter(g=>g.some(limits) && g.some(explains));
  const missing = revisions.filter(g=>!g.some(m=>has(m,check)));
  const terse = readable.filter(m=>m.followUp && has(m,go));
  const gaps = groups.filter(g=>g.some(asks) && !g.some(explains));
  const chains = groups.filter(g=>g.filter(revises).length>=3);
  const mixed = groups.filter(g=>g.some(asks) && g.some(revises));
  const styles = [
    ["The Investigator", "You ask how it works before moving on."],
    ["The Architect", "You define the boundaries of the task."],
    ["The Explainer", "You give the goal and the reason behind it."],
    ["The Editor", "You steer by refining the first draft."],
    ["The Director", "You set limits and refine as you go."],
    ["The Experimenter", "You pair questions with hands-on edits."],
    ["The Delegator", "You hand off the next move in a few words."],
    ["First Contact", "Waiting for a recurring pattern."],
  ];
  const peak = Math.max(q,p,a,i);
  const kind = n < 3 ? 7 : mixed.length >= Math.max(2,peak*.45) ? 5 :
    revisions.filter(g=>g.some(limits)).length>=Math.max(2,peak*.4) ? 4 :
    peak ? [q,p,a,i].indexOf(peak) : terse.length>=2 ? 6 : 7;
  const [personality, tagline] = styles[kind];
  const rows: Card["rows"] = [];
  const add = (label:string,text:string,example?:Prompt) => rows.push({label,text,example});
  if(n < 3 || kind === 7) {
    add("Strength", "Too little evidence for a recurring interaction style.");
    add("Weakness", "No reliable pattern yet.");
    add("Opportunity", "Try giving Pi a goal, one constraint and an example of a good result.");
    add("Threat", "A small sample can make a one-off request look like a habit.");
  } else {
    if(kind===4) add("Strength", `You paired constraints with revisions in ${count(revisions.filter(g=>g.some(limits)).length,"session")}. You give Pi a boundary and then fine-tune the result.`,revisions.find(g=>g.some(limits))?.find(revises));
    else if(kind===5) add("Strength", `You paired questions with revisions in ${count(mixed.length,"session")}. You turn exploration into feedback.`,mixed[0].find(asks));
    else if(kind===6) add("Strength", `You handed the next step back to Pi with ${count(terse.length,"short approval")}.`,terse[0]);
    else add("Strength", `${tagline} I saw this in ${peak} of ${n} sessions.`,readable.find(signals[kind][1]));
    if(late.length>=2) add("Weakness", `In ${count(late.length,"session")}, I first spotted a constraint in a follow-up. Pi may spend a turn guessing.`, late[0].find(limits));
    else if(gaps.length) add("Weakness", `In ${count(gaps.length,"session")}, you asked questions without a clear goal cue. Pi may miss the decision behind them.`,gaps[0].find(asks));
    else if(terse.length) add("Weakness", `${count(terse.length,"approval")} left the next step implicit. That works best when there is only one option.`,terse[0]);
    else add("Weakness", "I found no recurring blind spot in these prompts.");
    if(late.length>=2) add("Opportunity", `Move one “keep this” rule into your first message. Try “Change X, preserve Y, and show me the difference.”`,late[0][0]);
    else if(clear.length<p) add("Opportunity", `You paired goals with constraints in ${clear.length} of ${p} constrained sessions. Add a short “because” to help Pi choose between options.`,readable.find(limits));
    else add("Opportunity", "Before delegating, name one observable result that would make you accept the answer.");
    if(chains.length>=2) add("Threat", `${count(chains.length,"session")} had at least three edit requests. Without a stopping rule, small edits can crowd out the finish.`,chains[0].filter(revises)[2]);
    else if(missing.length) add("Threat", `I found no explicit check request in ${missing.length} of ${i} revision sessions. A polished answer can still hide a regression.`,missing[0].find(revises));
    else add("Threat", "A confident answer can anchor the next question. Ask what would disprove it.");
  }
  const card: Card = { eyebrow:"Interaction profile", title:"SWOT / " + personality, intro:`Based on ${count(n,"session")} with readable prompts. These are estimates.`, rows };
  return { attributes, personality, tagline, kind, card, sample:n };
}
