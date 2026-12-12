"use strict";

const size = 5;
const get = id => document.getElementById(id);

function records(table) {
  return table.rows.map(row => Object.fromEntries(
    table.columns.map((column, index) => [column, row[index]])
  ));
}

function buildPool(book) {
  const winners = new Map();
  for (const row of records(book.results)) {
    if (row["名次状态"] !== "正式名次" || Number(row["着順"]) !== 1) continue;
    const event = row["赛事 ID"];
    const id = row["赛驹 ID"];
    const name = row["马名（中文）"] || row["馬名"];
    // A shared title cannot be represented by a single answer slot.
    winners.set(event, winners.has(event) || !id || !name ? null : { id, name });
  }

  const series = new Map();
  for (const row of records(book.events)) {
    const key = row["赛事系列 ID"];
    const year = Number(String(row["比赛日期"]).slice(0, 4));
    const title = row["赛事（中文）"] || row["赛事（日文）"];
    if (!key || !year || !title) continue;
    if (!series.has(key)) series.set(key, new Map());
    const years = series.get(key);
    const winner = winners.get(row["赛事 ID"]);
    years.set(year, years.has(year) || !winner ? null : { year, title, winner });
  }

  const pool = [];
  for (const years of series.values()) {
    const windows = [];
    for (const start of years.keys()) {
      const entries = Array.from({ length: size }, (_, i) => years.get(start + i));
      if (entries.some(entry => !entry)) continue;
      const names = new Map(entries.map(({ winner }) => [winner.name, winner.id]));
      if (entries.some(({ winner }) => names.get(winner.name) !== winner.id)) continue;
      windows.push(entries);
    }
    if (windows.length) pool.push(windows);
  }
  return pool;
}

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle(entries) {
  const cards = entries.map(entry => entry.winner);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  if (cards.every((card, i) => card.id === entries[i].winner.id)) cards.push(cards.shift());
  return cards;
}

let pool;
let series;
let entries;
let cards;
let slots;
let active;
let finished;

function start() {
  series = pick(pool.length > 1 ? pool.filter(item => item !== series) : pool);
  entries = pick(series);
  cards = shuffle(entries);
  slots = Array(size).fill(null);
  active = 0;
  finished = false;
  get("series").textContent = [...new Set(entries.map(entry => entry.title))].join(" / ");
  render();
}

function selectYear(index) {
  if (finished) return;
  slots[index] = null;
  active = index;
  render();
}

function place(cardIndex) {
  if (finished || active < 0 || slots.includes(cardIndex)) return;
  slots[active] = cardIndex;
  active = slots.indexOf(null);
  render();
}

function label(text) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

function render() {
  let score = 0;
  get("years").replaceChildren(...entries.map(({ year, winner }, index) => {
    const slot = document.createElement("button");
    const card = cards[slots[index]];
    slot.append(label(year + " 年"), label(card ? card.name : "待填"));
    slot.disabled = finished;
    slot.onclick = () => selectYear(index);
    if (finished) {
      const correct = card.id === winner.id;
      if (correct) score++;
      slot.className = correct ? "correct" : "incorrect";
      slot.append(label(correct ? "✓ 正确" : "答案 · " + winner.name));
    } else if (index === active) {
      slot.className = "selected";
      slot.setAttribute("aria-current", "true");
    }
    return slot;
  }));

  get("cards").replaceChildren(...cards.map((card, index) => {
    const button = document.createElement("button");
    button.textContent = card.name;
    button.disabled = slots.includes(index);
    button.onclick = () => place(index);
    return button;
  }));
  get("pool").hidden = finished;
  get("again").hidden = !finished;
  get("submit").hidden = finished;
  get("submit").disabled = active >= 0;
  if (finished) {
    get("tip").textContent = score === size ? "五年全中！" : "答对 " + score + " / 5 年";
  } else if (active < 0) {
    get("tip").textContent = "已填满，点击年份可取回冠军卡。";
  } else {
    get("tip").textContent = "选一张冠军卡填入 " + entries[active].year + " 年，点击年份可切换或取回。";
  }
}

get("submit").onclick = () => {
  if (slots.includes(null) || finished) return;
  finished = true;
  render();
  get("again").focus({ preventScroll: true });
};
get("again").onclick = start;

try {
  pool = buildPool(globalThis.raceWorkbook);
  if (!pool.length) throw new Error("没有可用的连续五年赛果");
  start();
  get("message").hidden = true;
  get("board").hidden = false;
} catch (error) {
  console.error(error);
  get("message").textContent = "无法生成五年题目，请检查本地题库 data/race-data.js。";
}
