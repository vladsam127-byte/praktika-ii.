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
  } catch (error) {
    statusBox.className = "status error";
    statusBox.textContent = error.message || "Ошибка отправки. Попробуйте позже.";
  } finally {
    submitButton.disabled = false;
  }
});