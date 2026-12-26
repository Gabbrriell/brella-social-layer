"use strict";
const W = window.WALL || { event: { name: "Your event", hashtag: "#event" }, tracked: [], posts: [] };
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};
const num = (n) => Number(n || 0).toLocaleString("en-US");
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many || one + "s"}`;
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
const interactions = (p) => (p.like_count || 0) + (p.comment_count || 0) + (p.share_count || 0);
/* some networks return text with HTML entities (&amp;, &#39;). Decode to plain text; it is only ever shown via textContent. */
const box = document.createElement("textarea");
const decode = (s) => s.replace(/&(#\d+|#x[\da-f]+|[a-z]+\d*);/gi, (m) => { box.innerHTML = m; return box.value; });
W.posts.forEach((p) => { if (p.message) p.message = decode(decode(p.message)); });
const nets = [...new Set(W.posts.map((p) => p.platform))];
const day = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const hidden = new Set();
let filter = null;
const live = () => W.posts.filter((p) => !hidden.has(p));

/* tabs */
const tabs = ["wall", "publish", "report", "case"];
function show(id, push) {
  if (!tabs.includes(id)) id = "wall";
  tabs.forEach((t) => {
    $(t).hidden = t !== id;
    $("t-" + t).setAttribute("aria-selected", t === id);
    $("t-" + t).tabIndex = t === id ? 0 : -1;
  });
  if (id === "report") drawReport();
  if (id === "wall") fitTag();
  if (push) history.replaceState(null, "", "#/" + id);
}
tabs.forEach((t, i) => {
  $("t-" + t).onclick = () => show(t, true);
  $("t-" + t).onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    show(next, true);
    $("t-" + next).focus();
  };
});
addEventListener("hashchange", () => show(location.hash.slice(2)));

/* wall */
$("eventName").textContent = W.event.name;
$("hashtag").textContent = W.event.hashtag;
$("sampleNote").hidden = false;
if (!W.sample) $("sampleNote").textContent = `These are real public posts, pulled through the Juicer API. ${W.event.name} is only an example event and isn't connected to this demo.`;

/* keep the hashtag on one line, as big as the sign allows */
function fitTag() {
  const h = $("hashtag");
  if (!h.clientWidth) return;
  h.style.whiteSpace = "nowrap";
  h.style.fontSize = "100px";
  h.style.fontSize = Math.max(24, Math.min(96, Math.floor((h.clientWidth / h.scrollWidth) * 100) - 1)) + "px";
  h.style.whiteSpace = "";
}
function drawFilters() {
  $("filters").replaceChildren(
    ...[null, ...nets].map((n) => {
      const b = el("button", { textContent: n || "All networks", type: "button" });
      b.setAttribute("aria-pressed", filter === n);
      b.onclick = () => { filter = n; drawFilters(); drawWall(); };
      return b;
    })
  );
}
/* every card links to the original, so drop raw links and extra blank lines */
const tidy = (s) => {
  const t = s.replace(/https?:\/\/\S+/g, "").replace(/\bwww\.\S+/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return t.length > 240 ? t.slice(0, 237).replace(/\s+\S*$/, "") + "..." : t;
};
const author = (p) => (p.poster && (p.poster.name || p.poster.display_name)) || "";
/* newest first, but keep one busy account from filling the screen */
function spread(list, gap = 8) {
  const left = [...list], out = [];
  while (left.length) {
    const recent = new Set(out.slice(-gap).map(author));
    const i = left.findIndex((p) => !recent.has(author(p)));
    out.push(left.splice(Math.max(i, 0), 1)[0]);
  }
  return out;
}
function card(p) {
  const who = (p.poster && (p.poster.display_name || p.poster.name)) || "Someone";
  const media = (p.media || []).find((m) => m.local || safeUrl(m.preview_image_url) || (m.type === "image" && safeUrl(m.url)));
  const src = media && (media.local || safeUrl(media.preview_image_url) || safeUrl(media.url));
  const c = el("article", { className: "post" + (src ? "" : " text") });
  if (src) {
    const img = el("img", { className: "pic", src, alt: media.alt_text || `Photo posted by ${who}`, loading: "lazy" });
    img.onerror = () => { img.remove(); c.classList.add("text"); };
    c.append(img);
  }
  const msg = tidy(p.message || "");
  if (msg.length > 150) c.classList.add("long");
  const link = safeUrl(p.url);
  const likes = !p.like_count ? null : el("span", { textContent: plural(p.like_count, "like") });
  c.append(
    el("div", { className: "in" },
      el("div", { className: "who" }, el("b", { textContent: who }), el("span", { textContent: p.post_created_at ? day(p.post_created_at) : "" })),
      msg ? el("p", { textContent: msg }) : null,
      el("div", { className: "meta" },
        link ? el("a", { href: link, target: "_blank", rel: "noopener", textContent: `See on ${p.platform}` }) : el("span", { textContent: p.platform }),
        likes))
  );
  const h = el("button", { className: "hide", type: "button", textContent: "Hide post" });
  h.onclick = () => { hidden.add(p); drawWall(); };
  c.append(h);
  return c;
}
function drawWall() {
  const list = live().filter((p) => !filter || p.platform === filter);
  $("wallCount").textContent = `${plural(list.length, "post")} from ${plural(new Set(list.map((p) => p.platform)).size, "network")}`;
  $("posts").replaceChildren(
    ...(list.length ? spread(list).map(card) : [el("p", { className: "empty", textContent: "No posts to show. Pick another network, or bring back hidden posts." })])
  );
  $("restore").hidden = !hidden.size;
  $("restore").textContent = `Bring back ${plural(hidden.size, "hidden post")}`;
}
$("restore").onclick = () => { hidden.clear(); drawWall(); };
$("moderate").onclick = (e) => {
  const on = $("wall").classList.toggle("moderating");
  e.target.setAttribute("aria-pressed", on);
  e.target.textContent = on ? "Done moderating" : "Moderate posts";
  $("modHint").hidden = !on;
};
$("fullscreen").onclick = () => {
  const go = $("wall").requestFullscreen;
  if (!go) return toast("This browser can't go full screen here");
  go.call($("wall")).catch(() => toast("This browser can't go full screen here"));
};

/* schedule */
const tag = W.event.hashtag;
/* tracked companies on a real event are not necessarily sponsors, so never name them here */
const first = (W.sample && W.tracked[0]) || "[sponsor name]";
const templates = {
  "Speaker announcement": `Meet one of our speakers at ${W.event.name}.\n\n[Speaker name] is talking about [topic]. Who's coming? ${tag}`,
  "Session starting soon": `Starting in an hour: [session name] on the main stage. Grab a seat early. ${tag}`,
  "Sponsor thank you": `Thanks to ${first} for backing ${W.event.name}. Find them at booth [number]. ${tag}`,
};
Object.keys(templates).forEach((t) => $("tpl").append(el("option", { textContent: t })));
$("tpl").onchange = () => { $("text").value = templates[$("tpl").value]; };
$("tpl").onchange();
["LinkedIn", "Instagram", "X", "TikTok"].forEach((n, i) =>
  $("nets").append(el("label", {}, el("input", { type: "checkbox", value: n, checked: i < 2 }), n)));
const local = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; };
$("when").value = local(at(1, 10));
const queue = [
  { text: `Doors open at 9. Badge pickup is by the main entrance. ${tag}`, nets: ["LinkedIn", "X"], when: at(2, 8) },
  { text: `Thanks to ${first} for backing ${W.event.name}. ${tag}`, nets: ["LinkedIn"], when: at(3, 12) },
];
function payload(q) {
  const off = -q.when.getTimezoneOffset(), p = (n) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const iso = `${local(q.when)}:00${off < 0 ? "-" : "+"}${p(off / 60)}:${p(off % 60)}`;
  const body = { channels: q.nets.map((n) => ({ id: `<${n} channel id>` })), text: q.text, scheduled_at: iso, status: "scheduled" };
  return `POST https://api.juicer.io/v1/publishing/posts\nAuthorization: Bearer <server-side key>\nIdempotency-Key: <unique id>\n\n${JSON.stringify(body, null, 2)}`;
}
function drawQueue(added) {
  queue.sort((a, b) => a.when - b.when);
  $("queue").replaceChildren(...queue.map((q) =>
    el("li", { className: q === added ? "new" : "" },
      el("b", { textContent: q.when.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) }),
      el("p", { textContent: q.text }),
      el("span", { className: "small", textContent: q.nets.join(", ") }))));
  $("payload").textContent = payload(added || queue[0]);
}
$("composer").onsubmit = (e) => {
  e.preventDefault();
  const chosen = [...document.querySelectorAll("#nets input:checked")].map((i) => i.value);
  const when = new Date($("when").value), text = $("text").value.trim();
  const err = !text ? "Write something to post." : !chosen.length ? "Pick at least one network." : !(when > new Date()) ? "Pick a time in the future." : "";
  $("formError").textContent = err;
  if (err) return;
  const q = { text, nets: chosen, when };
  queue.push(q);
  drawQueue(q);
  toast("Post scheduled in this demo");
};

/* report */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentions = (list, name) => {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(name).replace(/\s+/g, "\\s*")}(?![\\p{L}\\p{N}])`, "iu");
  return list.filter((p) => re.test(p.message || ""));
};
const bar = (value, max, label) => {
  const i = el("i"); i.style.width = `${max ? (value / max) * 75 : 0}%`;
  return el("div", { className: "track" }, i, el("span", { textContent: label }));
};
function bars(id, rows) {
  const max = Math.max(...rows.map((r) => r[1]), 0);
  $(id).tBodies[0].replaceChildren(...rows.map(([k, v]) =>
    el("tr", {}, el("th", { textContent: k, scope: "row" }), el("td", {}, bar(v, max, num(v))))));
}
const tally = (list, key) => list.reduce((m, p) => m.set(key(p), (m.get(key(p)) || 0) + 1), new Map());
function drawReport() {
  const list = live(), total = list.reduce((s, p) => s + interactions(p), 0);
  const people = new Set(list.map((p) => p.poster && (p.poster.name || p.poster.display_name))).size;
  $("reportTitle").textContent = `${W.event.name}: what people posted`;
  const rows = W.tracked.map((n) => { const m = mentions(list, n); return { n, posts: m.length, acts: m.reduce((s, p) => s + interactions(p), 0) }; })
    .sort((a, b) => b.posts - a.posts || b.acts - a.acts);
  const top = rows[0] && rows[0].posts ? ` ${rows[0].n} came up the most, in ${plural(rows[0].posts, "post")}.` : "";
  $("reportLead").textContent = `${plural(people, "account")} shared ${plural(list.length, "post")} about ${tag}, and those got ${plural(total, "like, comment or share", "likes, comments and shares")}.${top}`;
  const max = Math.max(...rows.map((r) => r.posts), 0);
  $("sponsors").tBodies[0].replaceChildren(...rows.map((r) =>
    el("tr", {}, el("th", { textContent: r.n, scope: "row" }), el("td", { className: "n", textContent: num(r.posts) }),
      el("td", { className: "barcell" }, bar(r.posts, max, list.length ? Math.round((r.posts / list.length) * 100) + "%" : "0%")),
      el("td", { className: "n", textContent: num(r.acts) }))));
  bars("byNet", [...tally(list, (p) => p.platform)].sort((a, b) => b[1] - a[1]));
  const dated = list.filter((p) => p.post_created_at).sort((a, b) => new Date(a.post_created_at) - new Date(b.post_created_at));
  bars("byDay", [...tally(dated, (p) => day(p.post_created_at))].slice(-7));
  $("best").replaceChildren(...[...list].sort((a, b) => interactions(b) - interactions(a)).slice(0, 3).map((p) =>
    el("li", {}, el("b", { textContent: `${(p.poster || {}).display_name || "Someone"} on ${p.platform}` }),
      el("p", { textContent: (p.message || "").slice(0, 220) }), el("span", { className: "small", textContent: plural(interactions(p), "interaction") }))));
}
$("print").onclick = () => print();

/* business case: Juicer Platform Partner list price and credits, from juicer.io/api, Dec 2026 */
const FEE = 2500, CREDITS = 37500, PER_EVENT = 3 * 24 * 3;
function drawCase() {
  const price = +$("price").value, ev = +$("events").value, rev = price * ev, need = Math.ceil(FEE / price);
  $("priceOut").textContent = "$" + num(price);
  $("eventsOut").textContent = num(ev);
  $("verdict").textContent = rev >= FEE
    ? `$${num(rev)} a month in add-on revenue, $${num(rev - FEE)} after Juicer's fee. It breaks even at ${plural(need, "event")}.`
    : `$${num(rev)} a month doesn't cover Juicer's fee yet. It breaks even at ${plural(need, "event")}.`;
  $("calcNote").textContent = `Uses Juicer's listed Platform Partner price, from $${num(FEE)} a month with ${num(CREDITS)} credits. Checking 3 one-credit networks every hour for 3 days takes ${PER_EVENT} credits per event, so ${plural(ev, "event")} would use ${num(ev * PER_EVENT)}. The add-on price is yours to set, and nothing here is a quote.`;
}
$("price").oninput = $("events").oninput = drawCase;

let timer;
function toast(t) { $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(timer); timer = setTimeout(() => $("toast").classList.remove("on"), 2600); }

drawFilters(); drawWall(); drawQueue(); drawCase(); show(location.hash.slice(2));
document.fonts.ready.then(fitTag);
addEventListener("resize", fitTag);
document.addEventListener("fullscreenchange", fitTag);
