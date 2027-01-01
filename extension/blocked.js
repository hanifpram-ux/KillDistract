const address = decodeURIComponent(location.search.slice(1));
const isPage = /^https?:/.test(address);
const [partOf, part] = location.hash.slice(1).split("/");
const MOTIVATIONS = 6;
const motivation = 1 + Math.floor(Math.random() * MOTIVATIONS);
const MINUTE = 60_000;

const $ = (id) => document.getElementById(id);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
let reported = false;

/** What the page itself turned out to hold, as long as that is still blocked. */
function foundThere(active) {
  const service = active.find(({ id, until }) => id === partOf && !(until && Date.now() >= until));
  const feature = service?.features.find(({ id, blocked }) => id === part && blocked);
  return feature ? { service, feature } : null;
}

function render(state) {
  const active = state?.active ?? [];
  const block = isPage && (findBlock(active, address) ?? foundThere(active));
  if (!block) {
    // No longer blocked: go back to where the person was heading.
    if (isPage) location.replace(address);
    return;
  }
  const { service, feature } = block;
  const { page, language } = state;
  if (!reported) {
    reported = true;
    chrome.runtime.sendMessage({ blocked: service.id }).catch(() => {});
  }
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";

  const what = feature ? `${service.name} ${feature.label}` : service.name;
  document.title = $("title").textContent = fill(page.blocked, { what });
  // The rest of a site is worth pointing out only when its front page really opens.
  const home = `https://${service.matches[0].host}/`;
  const restOpens = feature && !findBlock(active, home);
  $("why").textContent = [fill(page[`why_${service.when}`], { what }), restOpens && fill(page.restOpens, { name: service.name })]
    .filter(Boolean)
    .join(" ");
  $("until").textContent = service.until ? opensAgain(page, language, service.until) : "";
  $("motivation").textContent = state.message || page[`motivation${motivation}`];
  $("madeBy").textContent = fill(page.madeBy, { name: "Hanif Pramono" });
  $("change").textContent = fill(page.change, { name: service.name });

  const allowed = feature && service.features.find((f) => f.home && !f.blocked);
  const link = $("open");
  link.hidden = !allowed && !restOpens;
  if (!link.hidden) {
    link.href = allowed ? allowed.home : home;
    link.textContent = fill(page.open, { name: allowed ? allowed.label : service.name });
  }
  $("back").hidden = history.length < 2;
  $("back").textContent = page.back;
  document.querySelector("main").hidden = false;
  drawDay(language, service.until);
}

const clock = (language, options) => new Intl.DateTimeFormat(`${language}-u-nu-latn`, options);

function opensAgain(page, language, until) {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / MINUTE));
  const sameDay = new Date(until).toDateString() === new Date().toDateString();
  const time = clock(language, { ...(sameDay ? {} : { weekday: "long" }), hour: "2-digit", minute: "2-digit" }).format(until);
  const relative = new Intl.RelativeTimeFormat(`${language}-u-nu-latn`);
  const wait = minutes < 90 ? relative.format(minutes, "minute") : relative.format(Math.round(minutes / 60), "hour");
  return fill(page.opensAgain, { time: `${time} (${wait})` });
}

/** Today from midnight to midnight, as the edge of an eclipsed disc. */
function drawDay(language, until) {
  const radius = 600;
  const spread = 50;
  const turn = (hour) => -spread + (hour / 24) * 2 * spread;
  const point = (hour, r = radius) => {
    const a = (turn(hour) * Math.PI) / 180;
    return [r * Math.sin(a), 640 - r * Math.cos(a)].map((n) => n.toFixed(1));
  };
  const arc = (from, to) => `M${point(from)}A${radius} ${radius} 0 0 1 ${point(to)}`;
  const midnight = new Date().setHours(0, 0, 0, 0);
  const hourOf = (time) => Math.min(24, (time - midnight) / (60 * MINUTE));
  const now = hourOf(Date.now());
  const end = until ? hourOf(until) : 24;
  const label = (hour, text, r) => {
    const [x, y] = point(hour, r);
    return `<text x="${x}" y="${y}">${text}</text>`;
  };
  const time = (at) => clock(language, { hour: "2-digit", minute: "2-digit" }).format(at);

  let svg = `<defs><linearGradient id="ground" x2="0" y2="1"><stop stop-color="#171614"/><stop offset="1" stop-color="#171614" stop-opacity="0"/></linearGradient></defs>`;
  svg += `<path d="${arc(0, 24)}Z" fill="url(#ground)"/><path d="${arc(0, 24)}" fill="none" stroke="#ffffff2e"/>`;
  svg += `<path d="${arc(now, end)}" fill="none" stroke="#f7f5f2" stroke-width="2.5"/>`;
  for (let quarter = 0; quarter <= 96; quarter++) {
    const hour = quarter / 4;
    const [x1, y1] = point(hour, radius - 14);
    const [x2, y2] = point(hour, radius - (quarter % 12 === 0 ? 30 : 22));
    const lit = hour >= now && hour <= end;
    svg += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${lit ? "#f7f5f2" : "#ffffff30"}" stroke-width="${quarter % 12 === 0 ? 2 : 1.1}"/>`;
  }
  for (const hour of [6, 12, 18]) svg += label(hour, hour, radius - 48);
  if (until && end < 24 && end - now > 0.8) {
    const [x, y] = point(end);
    svg += `<g class="end"><circle cx="${x}" cy="${y}" r="4.5" fill="#f7f5f2"/>${Math.abs(end - now) > 1 ? label(end, time(until), radius + 14) : ""}</g>`;
  }
  const [x, y] = point(now);
  svg += `<circle cx="${x}" cy="${y}" r="12" fill="#000" stroke="#f7f5f2" stroke-width="2.5"/><circle cx="${x}" cy="${y}" r="6" fill="#f7f5f2"/>`;
  $("day").innerHTML = svg;
}

$("back").addEventListener("click", () => history.back());
const refresh = () => chrome.storage.local.get("state").then(({ state }) => render(state));
chrome.storage.onChanged.addListener(refresh);
setInterval(refresh, 5000);
refresh();
