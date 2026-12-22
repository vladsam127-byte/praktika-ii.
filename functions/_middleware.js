
export async function onRequest(context) {
  const response = await context.next();

  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("text/html")) {
    return response;
  }

  return new HTMLRewriter()
    .on("body", {
      element(element) {
        element.append(`
          <footer style="
            padding: 24px 16px;
            text-align: center;
            font-size: 14px;
            color: #777;
            border-top: 1px solid #ddd;
            margin-top: 30px;
          ">
            <p>Самойленко Владислав Юрьевич</p>
            <p>ИНН 481402001449</p>
            <p>
              <a href="/oferta.html" style="color: #16834a; text-decoration: none;">
                Публичная оферта
              </a>
              &nbsp; | &nbsp;
              <a href="/privacy.html" style="color: #16834a; text-decoration: none;">
                Политика обработки персональных данных
              </a>
            </p>
          </footer>
        `, { html: true });
      }
    })
    .transform(response);
}
