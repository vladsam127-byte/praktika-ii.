// Website studio analytics: opt-in only, no session recording or form values.
const WEBSITE_METRIKA_ID = 116320571;
const WEBSITE_METRIKA_CONSENT = "praktika_website_analytics_v1";
let websiteAnalyticsAllowed = false;
let websiteAnalyticsStarted = false;

function startWebsiteAnalytics() {
  if (websiteAnalyticsStarted || !websiteAnalyticsAllowed) return;
  try {
    window.ym = window.ym || function () {
      (window.ym.a = window.ym.a || []).push(arguments);
    };
    window.ym.l = +new Date();
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://mc.yandex.ru/metrika/tag.js";
    document.head.appendChild(script);
    window.ym(WEBSITE_METRIKA_ID, "init", {
      clickmap: false, trackLinks: false, accurateTrackBounce: true, webvisor: false
    });
    websiteAnalyticsStarted = true;
  } catch (_) { /* Analytics must never interrupt the form. */ }
}

function recordWebsiteRequest() {
  if (!websiteAnalyticsAllowed || !websiteAnalyticsStarted) return;
  try { window.ym(WEBSITE_METRIKA_ID, "reachGoal", "website_request_success"); }
  catch (_) { /* Keep successful submissions successful. */ }
}

function setupWebsiteAnalyticsConsent() {
  if (location.hostname !== "courses-example-ru.ru") return;
  let preference = null;
  try { preference = localStorage.getItem(WEBSITE_METRIKA_CONSENT); } catch (_) {}
  const panel = document.createElement("aside");
  panel.setAttribute("aria-label", "Настройки аналитики");
  panel.style.cssText = "max-width:760px;margin:12px auto;padding:16px;border:1px solid #536044;border-radius:12px;background:#1c2018;color:#f0f3ea;font-size:13px;line-height:1.55";
  panel.innerHTML = '<p style="margin:0 0 12px">Разрешить Яндекс Метрике собирать статистику посещений и успешных заявок? Сервис может использовать cookie и технические данные устройства. Имя, контакты и текст заявки в цель не передаются. Можно отказаться — форма продолжит работать. <a href="/privacy" style="color:inherit;text-decoration:underline">Подробнее</a>.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-analytics="allow">Разрешить</button><button type="button" class="btn alt" data-analytics="deny">Отказаться</button></div>';
  const header = document.querySelector("header");
  if (!header) return;
  header.after(panel);
  panel.hidden = preference === "allow" || preference === "deny";
  websiteAnalyticsAllowed = preference === "allow";
  if (websiteAnalyticsAllowed) startWebsiteAnalytics();
  panel.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-analytics]");
    if (!choice) return;
    const allowed = choice.dataset.analytics === "allow";
    let saved = false;
    try {
      localStorage.setItem(WEBSITE_METRIKA_CONSENT, allowed ? "allow" : "deny");
      saved = true;
    } catch (_) {
      if (!allowed) {
        try { localStorage.removeItem(WEBSITE_METRIKA_CONSENT); saved = true; } catch (_) {}
      }
    }
    if (!allowed && websiteAnalyticsStarted) {
      websiteAnalyticsAllowed = false;
      try { window.ym(WEBSITE_METRIKA_ID, "destruct"); } catch (_) {}
      if (saved) { location.reload(); return; }
      panel.querySelector("p").textContent = "Статистика отключена для этой страницы. Браузер не позволил сохранить отказ: при следующем посещении проверьте настройки аналитики.";
      return;
    }
    websiteAnalyticsAllowed = allowed;
    panel.hidden = true;
    if (allowed) startWebsiteAnalytics();
  });
  const footer = document.querySelector("footer .footin");
  if (footer) {
    const settings = document.createElement("button");
    settings.type = "button";
    settings.textContent = "Настройки аналитики";
    settings.style.cssText = "background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit";
    settings.addEventListener("click", () => { panel.hidden = false; panel.scrollIntoView({block:"center"}); panel.querySelector("button").focus(); });
    footer.appendChild(settings);
  }
}

try { setupWebsiteAnalyticsConsent(); } catch (_) { /* Form works without analytics. */ }

const form = document.getElementById("siteRequest");
const statusBox = document.getElementById("formStatus");
const submitButton = document.getElementById("sendRequest");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusBox.className = "status";
  statusBox.textContent = "Отправляем заявку…";
  submitButton.disabled = true;
  const data = new FormData(form);
  const description = String(data.get("description") || "").trim();
  try {
    const response = await fetch("/api/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.get("name"),
        contact: data.get("contact"),
        track: ("Заказ сайта: " + description).slice(0, 200),
        consent: data.get("consent") ? "on" : ""
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || "Не удалось отправить заявку.");
    form.reset();
    statusBox.className = "status success";
    statusBox.textContent = "Спасибо! Заявка отправлена. Мы свяжемся с вами.";
    recordWebsiteRequest();
  } catch (error) {
    statusBox.className = "status error";
    statusBox.textContent = error.message || "Ошибка отправки. Попробуйте позже.";
  } finally {
    submitButton.disabled = false;
  }
});
