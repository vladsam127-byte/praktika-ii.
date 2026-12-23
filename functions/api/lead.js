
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

  if (body.consent !== "on") {
    return json({ error: "Подтвердите согласие на обработку персональных данных." }, 400);
  }

  if (!env.RESEND_API_KEY || !env.LEAD_EMAIL) {
    return json({ error: "Не настроены почтовые параметры Cloudflare." }, 500);
  }

  const message = [
    "Новая заявка с сайта Практика ИИ",
    `Имя: ${name}`,
    `Контакт: ${contact}`,
    `Направление: ${track}`,
  ].join("\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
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
    });

    if (!response.ok) {
      console.error("Resend error:", response.status, await response.text());
      return json({ error: "Не удалось отправить письмо. Проверьте настройки почты." }, 502);
    }

    return json({ ok: true });
  } catch (error) {
    console.error("Email request failed:", error);
    return json({ error: "Ошибка соединения с почтовым сервисом." }, 502);
  }
}// Обновление отправки заявок
