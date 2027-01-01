// Lets the person point at something on the page and hide it for good.

(() => {
  document.querySelector("antdist-picker")?.remove();

  const host = document.createElement("antdist-picker");
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
    <style>
      :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; cursor: crosshair; }
      #box { position: fixed; box-sizing: border-box; border: 2px solid #f7f5f2; outline: 2px solid #000; background: #0000004d; pointer-events: none; }
      #bar { position: fixed; inset-inline: 0; bottom: 20px; margin: auto; box-sizing: border-box; width: max-content; max-width: calc(100vw - 32px);
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px; border-radius: 16px; background: #000; color: #f7f5f2;
        border: 1px solid #ffffff33; font: 500 14px/1.4 system-ui, sans-serif; cursor: default; }
      span { padding: 0 10px; }
      button { height: 36px; padding: 0 14px; border: 0; border-radius: 10px; background: #ffffff1f; color: inherit; font: inherit; cursor: pointer; }
      button:hover { background: #ffffff33; }
      #hide { background: #f7f5f2; color: #000; font-weight: 600; }
      button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
      [hidden] { display: none; }
    </style>
    <div id="box" hidden></div>
    <div id="bar" role="dialog"><span></span><button id="wider"></button><button id="narrower"></button><button id="hide"></button><button id="cancel"></button></div>`;
  const $ = (id) => root.getElementById(id);
  const controls = ["wider", "narrower", "hide"];
  /** From what was clicked outwards; `level` says how far. */
  let chain = [];
  let level = 0;
  let chosen = false;

  function draw() {
    const box = chain[level]?.getBoundingClientRect();
    $("box").hidden = !box;
    if (box) Object.assign($("box").style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    for (const id of controls) $(id).hidden = !chosen;
    $("wider").disabled = level >= chain.length - 1;
    $("narrower").disabled = level === 0;
  }

  function aim({ clientX, clientY }) {
    const target = document.elementsFromPoint(clientX, clientY).find((element) => element !== host);
    chain = [];
    for (let element = target; element && element !== document.body && element !== document.documentElement; element = element.parentElement) {
      chain.push(element);
    }
    level = 0;
  }

  const isBar = (event) => event.composedPath().includes($("bar"));
  const close = () => {
    host.remove();
    removeEventListener("keydown", onKey, true);
    removeEventListener("scroll", draw, true);
  };
  const onKey = (event) => {
    if (event.key !== "Escape") return;
    event.stopImmediatePropagation();
    close();
  };

  // A closed root hides its parts from listeners on the host, so listen inside.
  const cover = document.createElement("div");
  cover.style.cssText = "position:fixed;inset:0";
  root.insertBefore(cover, $("box"));
  cover.addEventListener("pointermove", (event) => {
    if (chosen) return;
    aim(event);
    draw();
  });
  cover.addEventListener("click", (event) => {
    if (isBar(event)) return;
    aim(event);
    chosen = chain.length > 0;
    draw();
  });
  $("wider").onclick = () => { level += 1; draw(); };
  $("narrower").onclick = () => { level -= 1; draw(); };
  $("cancel").onclick = close;
  $("hide").onclick = () => {
    chrome.runtime.sendMessage({ hide: selectorFor(chain[level]) });
    close();
  };
  addEventListener("keydown", onKey, true);
  addEventListener("scroll", draw, true);

  chrome.storage.local.get("state").then(({ state: { page, language } }) => {
    $("bar").dir = language === "ar" ? "rtl" : "ltr";
    $("bar").firstElementChild.textContent = page.pickHint;
    for (const id of [...controls, "cancel"]) $(id).textContent = page[`pick_${id}`];
    draw();
    document.documentElement.append(host);
  });

  /**
   * The shortest way to name just this element. Made-up looking names change
   * with every visit, so those are left out.
   */
  function selectorFor(target) {
    const steady = (name) => name.length < 40 && !/\d{3}|^\d|[A-Z].*\d|\d.*[A-Z]|__?[a-z\d]*[A-Z]/.test(name);
    const only = (selector) => document.querySelectorAll(selector).length === 1;
    let path = "";
    for (let element = target; element; element = element.parentElement) {
      const tag = CSS.escape(element.localName);
      const end = path && ` > ${path}`;
      if (element.id && steady(element.id) && only(`#${CSS.escape(element.id)}`)) return `#${CSS.escape(element.id)}${end}`;
      const classes = [...element.classList].filter(steady).map((name) => `.${CSS.escape(name)}`).join("");
      if (classes && only(`${tag}${classes}${end}`)) return `${tag}${classes}${end}`;
      const alike = [...(element.parentElement?.children ?? [])].filter((other) => other.localName === element.localName);
      path = `${tag}${alike.length > 1 ? `:nth-of-type(${alike.indexOf(element) + 1})` : ""}${end}`;
    }
    return path;
  }
})();
