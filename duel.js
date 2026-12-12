"use strict";

const rounds = 5;
const byId = id => document.getElementById(id);
const play = byId("play");
const next = byId("next");
const past = byId("past");
const choices = byId("choices");
let rivalries;
let questions;
let answers;

function rows(table) {
  return table.rows.map(row => Object.fromEntries(
    table.columns.map((name, index) => [name, row[index]])
  ));
}

function buildRivalries(book) {
  const events = new Map();
  for (const row of rows(book.results)) {
    const eventId = row["赛事 ID"];
    const id = row["赛驹 ID"];
    const rank = Number(row["着順"]);
    const name = row["马名（中文）"] || row["馬名"];
    if (!id || !eventId || !name || row["名次状态"] !== "正式名次" ||
        !Number.isInteger(rank) || rank < 1) continue;
    if (!events.has(eventId)) events.set(eventId, new Map());
    events.get(eventId).set(id, { id, name, rank, jp: row["馬名"] });
  }

  const pairs = new Map();
  for (const [eventId, runners] of events) {
    const horses = [...runners.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const [index, a] of horses.entries()) {
      for (const b of horses.slice(index + 1)) {
        if (a.rank === b.rank || a.name === b.name) continue;
        const key = a.id + "/" + b.id;
        if (!pairs.has(key)) pairs.set(key, []);
        pairs.get(key).push({ eventId, a, b });
      }
    }
  }
  return [...pairs.values()].filter(pair => pair.length >= 3);
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function draw(pool) {
  const used = new Set();
  const game = [];
  for (const pair of shuffle(pool)) {
    const meeting = shuffle(pair).find(item => !used.has(item.eventId));
    if (!meeting) continue;
    used.add(meeting.eventId);
    game.push({ pair, meeting, horses: shuffle([meeting.a, meeting.b]) });
    if (game.length === rounds) break;
  }
  return game;
}

function element(tag, label, style) {
  const node = document.createElement(tag);
  node.textContent = label;
  if (style) node.className = style;
  return node;
}

const events = new Map();
function describe(meeting) {
  const event = events.get(meeting.eventId);
  return event.date + " · " + event.name;
}

function updateStatus() {
  const correct = answers.filter(answer => answer.correct).length;
  const currentRound = next.hidden ? answers.length + 1 : answers.length;
  byId("round").textContent = "第 " + currentRound + " / " + rounds + " 轮";
  byId("score").textContent = "答对 " + correct + " 题";
  byId("progress").replaceChildren(...questions.map((_, index) => {
    const answer = answers[index];
    if (answer) return element("span", answer.correct ? "✓" : "×", answer.correct ? "right" : "wrong");
    return element("span", index + 1, index === answers.length && next.hidden ? "current" : "");
  }));
  return correct;
}

function showRound() {
  const { meeting, horses } = questions[answers.length];
  const event = events.get(meeting.eventId);
  next.hidden = past.hidden = true;
  past.open = false;
  byId("feedback").textContent = "";
  byId("venue").textContent = [event.date, event.track].filter(Boolean).join("　·　");
  byId("race").textContent = event.name;
  choices.replaceChildren();
  for (const horse of horses) {
    const button = element("button", "", "horse");
    const art = element("span", "", "art");
    button.append(art, element("strong", horse.name), element("small", horse.jp === horse.name ? "" : horse.jp),
      element("span", "选它获胜", "pick"));
    button.onclick = () => answerRound(horse);
    choices.append(button);
  }
  updateStatus();
  if (answers.length) byId("race").focus({ preventScroll: true });
}

function answerRound(selected) {
  if (!next.hidden) return;
  const { meeting, pair, horses } = questions[answers.length];
  const winner = meeting.a.rank < meeting.b.rank ? meeting.a : meeting.b;
  const correct = winner === selected;
  answers.push({ correct, selected, winner });
  horses.forEach((horse, index) => {
    const button = choices.children[index];
    button.disabled = true;
    button.classList.toggle("winner", horse === winner);
    button.classList.toggle("miss", horse === selected && !correct);
    button.lastElementChild.textContent = (horse === selected ? "你的选择 · " : "") + "第 " + horse.rank + " 名";
  });
  byId("feedback").textContent = (correct ? "猜对了！" : "猜错了。") + winner.name + " 的名次更靠前。";
  next.textContent = answers.length === rounds ? "查看本局成绩 →" : "下一轮 →";
  next.hidden = past.hidden = false;
  past.querySelector("summary").textContent = "查看题库中的 " + pair.length + " 次交手";
  const history = [...pair].sort((a, b) => describe(a).localeCompare(describe(b)));
  byId("meetings").replaceChildren(...history.map(item => {
    const line = element("div", "", "line");
    const ordered = item.a.id === horses[0].id ? [item.a, item.b] : [item.b, item.a];
    line.append(element("span", describe(item)), element("b", ordered.map(h => h.name + " 第" + h.rank).join("　")));
    if (item === meeting) line.classList.add("active");
    return line;
  }));
  updateStatus();
  next.focus({ preventScroll: true });
}

next.onclick = () => {
  if (answers.length < rounds) return showRound();
  play.hidden = true;
  byId("finish").hidden = false;
  const correct = updateStatus();
  byId("result").textContent = correct === rounds ? "五轮全中！" : "本局答对 " + correct + " / " + rounds + " 题";
  byId("review").replaceChildren(...answers.map((answer, index) => {
    const { horses, meeting } = questions[index];
    const line = element("div", "", "line");
    line.append(element("span", (answer.correct ? "✓ " : "× ") + describe(meeting)),
      element("b", horses.map(h => (h === answer.selected ? "你选了" : "") + h.name + " 第" + h.rank + "名").join("　")));
    return line;
  }));
  byId("result").focus();
};

function start() {
  questions = draw(rivalries);
  if (questions.length < rounds) {
    byId("message").textContent = "可用交手不足 5 轮，请更新题库。";
    return;
  }
  answers = [];
  byId("message").hidden = byId("finish").hidden = true;
  play.hidden = false;
  showRound();
}

byId("again").onclick = start;
try {
  const book = globalThis.raceWorkbook;
  for (const row of rows(book.events)) {
    events.set(row["赛事 ID"], { date: row["比赛日期"], name: row["赛事（中文）"] || row["赛事（日文）"], track: row["马场（中文）"] });
  }
  rivalries = buildRivalries(book);
  start();
} catch (error) {
  console.error(error);
  byId("message").textContent = "题库加载失败，请检查 data/race-data.js 后刷新。";
}
