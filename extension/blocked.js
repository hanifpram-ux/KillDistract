const address = decodeURIComponent(location.search.slice(1));

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
let reported = false;

function render(state) {
  const block = /^https?:/.test(address) && findBlock(state?.active ?? [], address);
  if (!block) {
    // No longer blocked: go back to where the person was heading.
    if (/^https?:/.test(address)) location.replace(address);
    return;
  }
  const { service, feature } = block;
  if (!reported) {
    reported = true;
    chrome.runtime.sendMessage({ blocked: service.id }).catch(() => {});
  }
  document.getElementById("message").textContent = state.message;
  document.documentElement.lang = state.language;
  document.documentElement.dir = state.language === "ar" ? "rtl" : "ltr";
  const what = feature ? `${service.name}: ${feature.label}` : service.name;
  const title = fill(state.page.blocked, { what });
  document.title = title;
  document.getElementById("title").textContent = title;

  const time = new Intl.DateTimeFormat(`${state.language}-u-nu-latn`, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  document.getElementById("until").textContent = service.until
    ? fill(state.page.opensAgain, { time: time.format(service.until) })
    : "";

  const allowed = feature && service.features.find((f) => f.home && !f.blocked);
  const link = document.getElementById("open");
  link.hidden = !allowed;
  if (allowed) {
    link.href = allowed.home;
    link.textContent = fill(state.page.open, { name: allowed.label });
  }
}

const refresh = () => chrome.storage.local.get("state").then(({ state }) => render(state));
chrome.storage.onChanged.addListener(refresh);
setInterval(refresh, 5000);
refresh();
