"use strict";

const rounds = 5;
const get = id => document.getElementById(id);
const next = get("next");
let pool;
let quiz;
let current;

function buildPool(table) {
  const riders = new Map();
  const columns = new Map(table.columns.map((name, index) => [name, index]));
  for (const row of table.rows) {
    const field = name => row[columns.get(name)];
    if (field("名次状态") !== "正式名次" || Number(field("着順")) !== 1) continue;
    const raw = field("騎手")?.trim().normalize("NFKC").replace(/\s+/g, " ");
    const rider = jockeyAliases.get(raw) ?? raw;
    const id = field("赛驹 ID");
    const horse = field("马名（中文）")?.trim();
    const date = field("レース日付");
    const race = field("赛事（中文）") || field("レース名");
    if (!rider || !id || !horse || !date || !race) continue;
    if (!riders.has(rider)) riders.set(rider, { rider, horses: new Map(), years: new Set() });
    const profile = riders.get(rider);
    if (!profile.horses.has(id)) profile.horses.set(id, []);
    profile.horses.get(id).push({ id, horse, race, date });
    profile.years.add(Number(date.slice(0, 4)));
  }
  return [...riders.values()].filter(profile => {
    const names = new Set([...profile.horses.values()].map(wins => wins[0].horse));
    return names.size >= 3;
  });
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeQuestion(profile) {
  const clues = [];
  for (const wins of shuffle(profile.horses.values())) {
    const win = wins[Math.floor(Math.random() * wins.length)];
    if (clues.some(item => item.horse === win.horse)) continue;
    clues.push(win);
    if (clues.length === 3) break;
  }
  clues.sort((a, b) => a.date.localeCompare(b.date));
  const years = clues.map(win => Number(win.date.slice(0, 4)));
  const others = shuffle(pool.filter(item => item !== profile));
  const nearby = others.filter(item =>
    [...item.years].some(year => year >= years[0] - 2 && year <= years[2] + 2)
  );
  const candidates = nearby.length >= 3 ? nearby : others;
  const options = shuffle([profile.rider, ...candidates.slice(0, 3).map(item => item.rider)]);
  return { clues, options, answer: profile.rider, choice: null };
}

function node(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

function statusCount() {
  const score = quiz.filter(q => q.choice === q.answer).length;
  get("round").textContent = "第 " + (current + 1) + " / " + rounds + " 轮";
  get("score").textContent = "答对 " + score + " 题";
  get("progress").replaceChildren(...quiz.map((q, i) => {
    if (!q.choice) return node("span", i + 1, current === i ? "current" : "");
    return q.choice === q.answer ? node("span", "✓", "right") : node("span", "×", "wrong");
  }));
  return score;
}

function answer(question, choice) {
  if (question !== quiz[current] || question.choice) return;
  question.choice = choice;
  for (const button of get("options").children) {
    button.disabled = true;
    if (button.textContent === question.answer) {
      button.className = "correct";
      button.textContent = "✓ " + question.answer;
    } else if (button.textContent === choice) {
      button.className = "incorrect";
      button.textContent = "× " + choice;
    }
  }
  statusCount();
  get("response").textContent = (choice === question.answer ? "猜对了！" : "猜错了。") +
    "三场比赛的获胜骑手都是 " + question.answer + "。";
  next.textContent = current === rounds - 1 ? "查看成绩 →" : "下一轮 →";
  next.hidden = false;
  next.focus({ preventScroll: true });
}

function showQuestion() {
  const question = quiz[current];
  next.hidden = true;
  get("response").textContent = "";
  get("wins").replaceChildren(...question.clues.map(win => {
    const card = node("article", "");
    card.append(node("strong", win.horse), node("time", win.date), node("span", win.race));
    return card;
  }));
  get("options").replaceChildren(...question.options.map(name => {
    const button = node("button", name);
    button.onclick = () => answer(question, name);
    return button;
  }));
  statusCount();
}

function start() {
  current = 0;
  quiz = shuffle(pool).slice(0, rounds).map(makeQuestion);
  get("question").hidden = false;
  get("review").hidden = true;
  showQuestion();
}

function finish() {
  get("question").hidden = true;
  const score = statusCount();
  get("response").textContent = score === rounds ? "五轮全中！" : "本局答对 " + score + " / 5 题";
  get("review").hidden = false;
  get("review").replaceChildren(...quiz.map(q => {
    const correct = q.answer === q.choice;
    const row = node("div", "", correct ? "line" : "line error");
    row.append(node("span", q.clues.map(win => win.horse).join("、")),
      node("b", correct ? "✓ " + q.answer : "× 你选了 " + q.choice + "，正确答案是 " + q.answer));
    return row;
  }));
  next.textContent = "再来一局 ↻";
}

next.onclick = () => {
  if (!get("review").hidden) start();
  else if (!quiz[current].choice) return;
  else if (current === rounds - 1) return finish();
  else {
    current++;
    showQuestion();
  }
  get("prompt").focus();
};

try {
  pool = buildPool(globalThis.raceWorkbook.results);
  if (pool.length < rounds) throw new Error("符合条件的骑手不足五位");
  start();
  get("notice").hidden = true;
  get("board").hidden = false;
} catch (error) {
  console.error(error);
  get("notice").textContent = "无法生成题目，请检查本地题库和骑手名单。";
}
