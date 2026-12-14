"use strict";
// Painel de usuários (só o dono). Mostra quem usa o Vértice e quando usou, nunca os valores financeiros de ninguém.
let adminCache = null,
  adminLoading = false,
  adminError = "";
const adminDate = (v) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const adminAgo = (v) => {
  if (!v) return "Nunca";
  const days = Math.floor((Date.now() - new Date(v).getTime()) / 86400000);
  if (Number.isNaN(days)) return "—";
  if (days <= 0) return "Hoje";
  if (days === 1) return "Ontem";
  if (days < 30) return `Há ${days} dias`;
  const months = Math.floor(days / 30);
  return months === 1 ? "Há 1 mês" : `Há ${months} meses`;
};
const adminActive = (u, days) => {
  const last = [u.last_sign_in_at, u.last_activity_at].filter(Boolean).map((v) => new Date(v).getTime());
  return last.length > 0 && Date.now() - Math.max(...last) <= days * 86400000;
};
function adminView() {
  if (!adminCache && !adminLoading && !adminError) loadAdminUsers();
  const head = pageHead("Quem usa o Vértice", "Quem tem conta no Vértice e quando usou. Os valores de cada pessoa continuam privados.");
  if (adminError)
    return `${head}<article class="panel admin-empty"><p>${esc(adminError)}</p><button type="button" class="btn" data-action="admin-refresh">Tentar de novo</button></article>`;
  if (!adminCache) return `${head}<article class="panel admin-empty"><p class="muted">Carregando usuários…</p></article>`;
  const list = adminCache,
    monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(),
    stats = [
      ["Contas", list.length],
      ["Ativos em 7 dias", list.filter((u) => adminActive(u, 7)).length],
      ["Ativos em 30 dias", list.filter((u) => adminActive(u, 30)).length],
      ["Novos neste mês", list.filter((u) => new Date(u.created_at).getTime() >= monthStart).length],
    ];
  const rows = list
    .map(
      (u) =>
        `<tr><td><div class="admin-user"><span class="avatar">${esc(String(u.display_name || u.email || "?").slice(0, 2).toUpperCase())}</span><div><strong>${esc(u.display_name || String(u.email || "").split("@")[0])}${u.founder ? ' <span class="founder-badge">Fundador</span>' : ""}</strong><small>${esc(u.email || "")}</small></div></div></td><td data-label="Criou a conta">${adminDate(u.created_at)}</td><td data-label="E-mail">${u.confirmed ? '<span class="tag ok">Confirmado</span>' : '<span class="tag warn">Pendente</span>'}</td><td data-label="Último login">${adminAgo(u.last_sign_in_at)}</td><td data-label="Último uso">${u.last_activity_at ? adminAgo(u.last_activity_at) : "Nunca salvou"}</td></tr>`,
    )
    .join("");
  return `${head}<div class="admin-stats">${stats.map(([k, v]) => `<article class="panel admin-stat"><span class="muted">${k}</span><strong>${v}</strong></article>`).join("")}</div><article class="panel admin-table-wrap"><div class="admin-table-head"><h2>Todas as contas</h2><button type="button" class="btn ghost" data-action="admin-refresh">${icon("sync")}Atualizar</button></div><table class="admin-table"><thead><tr><th>Pessoa</th><th>Criou a conta</th><th>E-mail</th><th>Último login</th><th>Último uso</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">Nenhuma conta ainda.</td></tr>'}</tbody></table></article>`;
}
async function loadAdminUsers() {
  if (adminLoading || typeof Account === "undefined") return;
  adminLoading = true;
  adminError = "";
  try {
    adminCache = await Account.adminUsers();
  } catch (error) {
    adminCache = null;
    adminError = /VERTICE_NOT_OWNER|42501/.test(String(error?.message || error?.code || ""))
      ? "Só o dono do Vértice pode ver esta área."
      : /PGRST202|42883/.test(String(error?.code || ""))
        ? "O painel ainda não foi ativado no banco."
        : Account.errorText(error);
  } finally {
    adminLoading = false;
    if (view === "users") render();
  }
}
document.addEventListener("click", (e) => {
  if (e.target.closest?.('[data-action="admin-refresh"]')) {
    adminCache = null;
    adminError = "";
    loadAdminUsers();
    if (view === "users") render();
  }
});
