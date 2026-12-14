"use strict";
// Aviso de armazenamento (LGPD): aparece uma vez por navegador. O Vértice só usa armazenamento essencial,
// então não há o que recusar; o aviso informa e leva para a página de privacidade.
(function () {
  const KEY = "vertice-aviso-armazenamento-v1";
  let seen = false;
  try {
    seen = localStorage.getItem(KEY) === "1";
  } catch (_) {}
  if (seen) return;
  function show() {
    if (document.querySelector(".storage-notice")) return;
    const box = document.createElement("div");
    box.className = "storage-notice";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Aviso de privacidade");
    const text = document.createElement("p");
    text.textContent =
      "O Vértice usa só o armazenamento essencial do navegador para manter você conectado e lembrar suas preferências. Sem anúncios e sem rastreamento. ";
    const link = document.createElement("a");
    link.href = "privacidade.html#armazenamento";
    link.textContent = "Saiba mais";
    text.appendChild(link);
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "btn primary";
    ok.textContent = "Entendi";
    ok.addEventListener("click", () => {
      try {
        localStorage.setItem(KEY, "1");
      } catch (_) {}
      box.remove();
    });
    box.append(text, ok);
    document.body.appendChild(box);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show);
  else show();
})();
