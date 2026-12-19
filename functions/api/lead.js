
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function clean(value, max = 1000) {
  return String(value ?? "").trim().slice(0, max);
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Некорректные данные формы." }, 400);
  }

  const name = clean(body.name, 120);
  const contact = clean(body.contact, 200);
  const track = clean(body.track, 200) || "Не выбрано";

  if (!name || !contact) {
    return json({ error: "Заполните имя и контакт для связи." }, 400);
  }

  const missing = [
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
    "RESEND_API_KEY",
    "LEAD_EMAIL",
  ].filter((key) => !env[key]);

  if (missing.length) {
    return json({ error: "Приём заявок пока не настроен. Проверьте переменные Cloudflare." }, 500);
  }

  const message = [
    "Новая заявка с сайта Практика ИИ",
    `Имя: ${name}`,
    `Контакт: ${contact}`,
    `Направление: ${track}`,
  ].join("\n");

  const telegramRequest = fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: message }),
    }
  ).then(async (response) => {
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error("Telegram delivery failed");
  });

  const emailRequest = fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Практика ИИ <onboarding@resend.dev>",
      to: [env.LEAD_EMAIL],
      subject: "Новая заявка с сайта Практика ИИ",
      text: message,
    }),
  }).then(async (response) => {
    if (!response.ok) throw new Error("Email delivery failed");
  });

  const results = await Promise.allSettled([telegramRequest, emailRequest]);
  if (results.some((result) => result.status === "rejected")) {
    return json({ error: "Не удалось отправить уведомление. Проверьте настройки Telegram и Resend." }, 502);
  }

  return json({ ok: true });
}
