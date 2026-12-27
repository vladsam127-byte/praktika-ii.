const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const SYSTEMS = {
  agent: "Ты персональный ИИ-агент пользователя. Следуй описанной роли и правилам. Отвечай на русском, ясно и по делу. Не утверждай, что выполнил действия вне чата.",
  document: "Ты аккуратный помощник по анализу документов. Отвечай только на основании предоставленного текста. Если данных нет, прямо скажи об этом. Не выдавай юридические выводы за консультацию юриста. При возможности указывай страницы из текста.",
  mentor: "Ты доброжелательный практический наставник по искусственному интеллекту. Объясняй простым русским языком, давай выполнимые задания и проверяй реалистичность плана.",
  business: "Ты консультант по запуску малого бизнеса. Разделяй факты, гипотезы и оценки. Не выдумывай рыночные цифры. Предлагай сначала дешёвую проверку спроса и законные способы продвижения.",
  voice: "Ты консультант образовательного проекта Практика ИИ. Отвечай по-русски кратко, дружелюбно и понятно. Если вопрос требует актуальных или профессионально проверяемых данных, обозначь ограничения."
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export async function onRequestPost({request,env}) {
  if (request.method !== "POST") return json({error:"Метод не поддерживается."},405);
  if (!env.AI) return json({error:"ИИ пока не подключён к платформе. Нужно добавить привязку Workers AI с именем AI в настройках Cloudflare Pages и выполнить повторную публикацию."},503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 26000) return json({error:"Запрос слишком большой. Сократите текст до 18 000 символов."},413);
  let body;
  try { body = await request.json(); } catch { return json({error:"Некорректный формат запроса."},400); }
  const task = String(body.task || "");
  if (!Object.hasOwn(SYSTEMS,task)) return json({error:"Неизвестный режим помощника."},400);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  if (!messages.length || messages.some(m => !m || !["user","assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 18000)) return json({error:"Проверьте текст запроса. Допустимая длина сообщения — до 18 000 символов."},400);
  let system = SYSTEMS[task];
  if (task === "agent") {
    const a = body.agent || {};
    const role = String(a.role || "").slice(0,1200);
    const rules = String(a.rules || "").slice(0,800);
    if (!role) return json({error:"Сначала задайте роль агента."},400);
    system += "\nРоль и задача агента: " + role + "\nПравила пользователя: " + rules;
  }
  try {
    const result = await env.AI.run(MODEL, {
      messages: [{role:"system",content:system},...messages],
      // Increased from 1100 to 2400 to reduce premature cut-offs on longer answers.
      max_tokens: 2400,
      temperature: 0.55
    });
    const reply = result?.response || result?.choices?.[0]?.message?.content || result?.output_text;
    if (!reply || typeof reply !== "string") return json({error:"Модель не вернула текст. Попробуйте ещё раз."},502);
    return json({reply:reply.slice(0,12000)});
  } catch (error) {
    console.error("Workers AI error:", error);
    return json({error:"Сервис ИИ временно не ответил. Возможно, модель недоступна для вашего аккаунта или исчерпан дневной бесплатный лимит. Попробуйте позже."},502);
  }
}