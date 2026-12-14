"use strict";
const Account = (() => {
  const config = window.VERTICE_CONFIG || {},
    safe = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
      );
  let client = null,
    user = null,
    store = null,
    mode = "gate",
    ready = false,
    generation = 0,
    authView = "login",
    recovery = false,
    starting = false,
    callbackNotice = null,
    confirmedNotice = null,
    verifiedOwner = false,
    verifiedFounder = false;
  const node = (s) => document.querySelector(s),
    configured =
      /^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(config.supabaseUrl || "") &&
      /^sb_publishable_[\w-]+$/.test(config.supabasePublishableKey || "");
  const redirect = () => {
    const u = new URL(location.href);
    u.search = "";
    u.hash = "";
    return u.href;
  };
  const cacheKey = (id) => "vertice-financas-v1:user:" + id;
  function errorText(error) {
    return AuthErrors.message(error);
  }
  function message(text, bad = false) {
    const el = node("#auth-message");
    el.textContent = text;
    el.classList.toggle("error", bad);
    el.hidden = !text;
  }
  // Mostra só os atalhos que fazem sentido na tela atual (antes, "Voltar para entrar" aparecia no próprio login).
  function links(view) {
    const show = {
      login: ["forgot", "resend"],
      signup: ["login"],
      forgot: ["login"],
      resend: ["login"],
      reset: [],
      unavailable: [],
    }[view] || [];
    document.querySelectorAll(".auth-links [data-auth-view]").forEach((b) => (b.hidden = !show.includes(b.dataset.authView)));
    const local = node(".auth-alt");
    if (local) local.hidden = ["reset", "unavailable"].includes(view);
  }
  function setGate(view = "login") {
    if (view === "unavailable") {
      authView = view;
      mode = "gate";
      ready = false;
      document.body.dataset.auth = "gate";
      node("#auth-title").textContent = "Conta acessada. Dados indisponíveis.";
      node("#auth-subtitle").textContent =
        "Sua entrada foi aceita. Não foi possível abrir os registros online; você não precisa criar a conta novamente.";
      node("#auth-tabs").hidden = true;
      node("#auth-form").innerHTML =
        '<button class="btn primary auth-submit" type="button" data-account="retry-data">Tentar abrir meus dados</button><button class="btn ghost" type="button" data-account="logout">Sair desta conta</button>';
      message("");
      links("unavailable");
      return;
    }
    authView = view;
    mode = "gate";
    ready = false;
    document.body.dataset.auth = "gate";
    node("#auth-title").textContent = {
      login: "Entrar no Vértice",
      signup: "Criar sua conta",
      forgot: "Recuperar o acesso",
      reset: "Escolha uma nova senha",
      resend: "Receber um novo link",
    }[view];
    node("#auth-subtitle").textContent = {
      login: "Seus números, do jeito que você deixou, em qualquer aparelho.",
      signup: "É grátis. Seus registros ficam separados e só você vê.",
      forgot: "Informe seu e-mail para receber o link de recuperação.",
      reset: "Use uma senha nova com pelo menos 8 caracteres.",
      resend: "Informe o e-mail usado no cadastro para reenviar a confirmação.",
    }[view];
    node("#auth-form").innerHTML =
      (view === "signup"
        ? '<label class="field"><span class="field-label">Como quer ser chamado?</span><input name="name" maxlength="60" autocomplete="nickname" required placeholder="Seu nome"></label>'
        : "") +
      (view !== "reset"
        ? '<label class="field"><span class="field-label">E-mail</span><input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="voce@exemplo.com"></label>'
        : "") +
      (["login", "signup", "reset"].includes(view)
        ? `<label class="field"><span class="field-label">${view === "reset" ? "Nova senha" : "Senha"}</span><span class="password-wrap"><input id="auth-password" type="password" name="password" autocomplete="${view === "login" ? "current-password" : "new-password"}" required minlength="${view === "login" ? 1 : 8}" maxlength="128" placeholder="${view === "login" ? "Sua senha" : "Pelo menos 8 caracteres"}"><button type="button" class="link" data-account="toggle-password">Mostrar</button></span></label>`
        : "") +
      (["signup", "reset"].includes(view)
        ? '<label class="field"><span class="field-label">Repita a senha</span><input type="password" name="confirmation" autocomplete="new-password" minlength="8" maxlength="128" required placeholder="A mesma senha"></label>'
        : "") +
      `<button class="btn primary auth-submit" type="submit">${{ login: "Entrar", signup: "Criar conta", forgot: "Enviar link de recuperação", reset: "Salvar nova senha", resend: "Reenviar confirmação" }[view]}</button>`;
    document
      .querySelectorAll("[data-auth-view]")
      .forEach((b) => b.setAttribute("aria-selected", String(b.dataset.authView === view)));
    node("#auth-tabs").hidden = ["forgot", "reset", "resend"].includes(view);
    links(view);
    message("");
    if (view === "login" && callbackNotice) message(errorText(callbackNotice), true);
  }
  function profile() {
    const cloud = mode === "cloud" && user,
      name = cloud
        ? String(user.user_metadata?.display_name || user.email?.split("@")[0] || "Minha conta").slice(0, 60)
        : "Sem conta";
    node(".profile-text").innerHTML =
      "<strong data-me-name>" + safe(name) + "</strong><small>" + safe(cloud ? user.email || "Conta online" : "Só neste aparelho") + "</small>";
    node(".avatar").textContent = cloud ? name.slice(0, 2).toUpperCase() : "EU";
  }
  function showApp() {
    ready = true;
    document.body.dataset.auth = mode;
    storageFailed = false;
    if (typeof Appearance !== "undefined") {
      Appearance.bind(mode === "cloud" ? "user:" + user.id : "local", state.appearance, (p) => {
        if (!ready) return false;
        state.appearance = p;
        return saveState(state);
      });
      if (typeof applyPrivacyPreference === "function") applyPrivacyPreference();
    }
    profile();
    render();
  }
  function status(info) {
    node("#save-status").textContent = info.message;
    document.body.classList?.toggle("is-syncing", ["syncing", "pending"].includes(info.kind));
    const banner = node("#cloud-notice"),
      warning = ["conflict", "offline", "warning"].includes(info.kind);
    banner.hidden = !warning;
    banner.className = "banner " + info.kind;
    if (!warning) return;
    banner.innerHTML = `<div><strong>${info.kind === "conflict" ? "Há duas versões da sua conta" : info.kind === "warning" ? "Atenção ao backup" : "Ainda não salvo na sua conta"}</strong><p>${safe(info.message)}</p></div><div class="row-actions">${info.kind === "conflict" ? '<button class="btn" data-account="load-remote">Usar a versão online</button><button class="btn" data-account="keep-local">Usar a deste aparelho</button>' : '<button class="btn" data-account="sync">Tentar de novo</button>'}<button class="btn ghost" data-account="export">Baixar backup</button></div>`;
  }
  async function readRemote(id) {
    const { data, error } = await client
      .from("vertice_states")
      .select("payload,revision,updated_at")
      .eq("user_id", id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  async function writeRemote(payload, revision, id) {
    const { data, error } = await client.rpc("vertice_save_state", {
      p_payload: payload,
      p_expected_revision: revision,
      p_owner: id,
    });
    if (error) throw error;
    return data?.[0];
  }
  async function handleSession(event, session) {
    if (event === "TOKEN_REFRESHED") {
      verifiedOwner = false;
      verifiedFounder = false;
      try {
        const result = await client.auth.getUser();
        if (!result.error && result.data.user?.id === user?.id) {
          verifiedOwner = VerticeSecurity.owner(result.data.user);
          verifiedFounder = verifiedOwner || result.data.user.app_metadata?.vertice_founder === true;
        }
      } catch (_) {}
      if (ready) render();
      return;
    }
    if (event === "PASSWORD_RECOVERY") {
      generation++;
      recovery = true;
      user = session?.user || null;
      store?.stop();
      store = null;
      setGate("reset");
      return;
    }
    if (recovery) return;
    if (!session?.user) {
      generation++;
      store?.stop();
      store = null;
      user = null;
      if (mode !== "local") {
        if (typeof resetWorkspaceContext === "function") resetWorkspaceContext();
        state = blank();
        setGate("login");
      }
      return;
    }
    callbackNotice = null;
    if (user?.id === session.user.id && mode === "cloud" && (ready || store)) {
      user = session.user;
      if (ready) profile();
      return;
    }
    const ticket = ++generation;
    if (typeof resetWorkspaceContext === "function") resetWorkspaceContext();
    verifiedOwner = false;
    verifiedFounder = false;
    store?.stop();
    store = null;
    user = session.user;
    mode = "cloud";
    ready = false;
    document.body.dataset.auth = "pending";
    state = blank();
    const id = user.id;
    const next = createCloudStore({
      userId: id,
      empty: blank,
      valid: Finance.valid,
      read: readRemote,
      write: writeRemote,
      readDraft: () => JSON.parse(localStorage.getItem(cacheKey(id)) || "null"),
      saveDraft: (d) => localStorage.setItem(cacheKey(id), JSON.stringify(d)),
      onState: (data) => {
        if (ticket === generation) {
          state = upgradeState(data);
          if (ready) render();
        }
      },
      onStatus: (info) => {
        if (ticket === generation) status(info);
      },
    });
    store = next;
    try {
      await next.load();
      if (ticket !== generation) return;
      try {
        if (typeof client.auth.getUser === "function") {
          const result = await client.auth.getUser();
          if (ticket !== generation) return;
          if (!result.error && result.data.user?.id === id) {
            verifiedOwner = VerticeSecurity.owner(result.data.user);
            verifiedFounder = verifiedOwner || result.data.user.app_metadata?.vertice_founder === true;
          }
        }
      } catch (_) {}
      if (ticket !== generation) return;
      showApp();
      if (confirmedNotice) {
        const kind = confirmedNotice;
        confirmedNotice = null;
        showConfirmed(kind);
      }
    } catch (error) {
      if (ticket !== generation) return;
      next.stop();
      store = null;
      setGate("unavailable");
      message(errorText(error), true);
    }
  }
  function enterLocal() {
    if (typeof resetWorkspaceContext === "function") resetWorkspaceContext();
    verifiedOwner = false;
    verifiedFounder = false;
    generation++;
    store?.stop();
    store = null;
    user = null;
    mode = "local";
    state = blank();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const value = JSON.parse(raw);
        if (Finance.valid(value)) state = upgradeState(value);
      }
    } catch (error) {}
    node("#cloud-notice").hidden = false;
    node("#cloud-notice").className = "banner";
    node("#cloud-notice").innerHTML =
      '<div><strong>Você está sem conta</strong><p>Os dados ficam só neste navegador. Crie uma conta grátis para salvar online e usar no celular e no computador.</p></div><div class="row-actions"><button class="btn" data-account="open">Entrar ou criar conta</button></div>';
    node("#save-status").textContent = "Salvo só neste aparelho";
    showApp();
  }
  function saveState(value) {
    if (mode === "cloud" && ready && store) return store.update(value);
    if (mode === "local") {
      try {
        localStorage.setItem(KEY, JSON.stringify(value));
        node("#save-status").textContent = "Salvo só neste aparelho";
        return true;
      } catch (error) {
        node("#save-status").textContent = "Sem salvar — exporte um backup";
        return false;
      }
    }
    return false;
  }
  async function start() {
    if (starting) return;
    starting = true;
    confirmedNotice = AuthErrors.confirmation(location.href);
    callbackNotice = AuthErrors.callback(location.href, window.history);
    node("#auth-form").addEventListener("submit", submit);
    if (!configured || !window.supabase?.createClient) {
      setGate("login");
      message("A versão online ainda não foi configurada pelo responsável. Você pode usar o modo local.", true);
      return;
    }
    try {
      client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: "vertice-auth-session-v1",
        },
      });
      client.auth.onAuthStateChange((event, session) => {
        setTimeout(() => handleSession(event, session), 0);
      });
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (!location.hash.includes("type=recovery")) await handleSession("INITIAL_SESSION", data.session);
      if (callbackNotice && mode === "gate") message(errorText(callbackNotice), true);
      else if (confirmedNotice && mode === "gate" && !data.session) {
        // Link aberto em outro aparelho ou sessão não criada: a conta já está confirmada, falta só entrar.
        setGate("login");
        message("E-mail confirmado! Sua conta está pronta. Agora é só entrar com seu e-mail e senha.");
        confirmedNotice = null;
      }
    } catch (error) {
      setGate("login");
      message(errorText(error), true);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (!client) {
      message("As contas online ainda não estão disponíveis. Use o modo local ou fale com o responsável.", true);
      return;
    }
    const form = e.target,
      button = form.querySelector('[type="submit"]'),
      d = new FormData(form),
      view = authView,
      email = String(d.get("email") || "").trim(),
      password = String(d.get("password") || "");
    if (["signup", "reset"].includes(view) && (password.length < 8 || password !== d.get("confirmation"))) {
      message("Use pelo menos 8 caracteres e repita a mesma senha nos dois campos.", true);
      return;
    }
    const weak = ["signup", "reset"].includes(view) && passwordProblem(password, email || user?.email || "");
    if (weak) {
      message(weak, true);
      return;
    }
    const wait = view === "login" ? loginWait() : 0;
    if (wait) {
      message(`Muitas senhas erradas seguidas. Por segurança, aguarde ${wait} segundos e tente de novo.`, true);
      return;
    }
    button.disabled = true;
    message("");
    try {
      if (view === "login") {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.code === "invalid_credentials" || /invalid login/i.test(error.message || "")) loginFailed();
          throw error;
        }
        loginGuard([]);
        form.reset();
        await handleSession("SIGNED_IN", data.session);
      } else if (view === "signup") {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: redirect(),
            data: {
              display_name: String(d.get("name") || "")
                .trim()
                .slice(0, 60),
            },
          },
        });
        if (error) throw error;
        form.reset();
        if (data.session) await handleSession("SIGNED_IN", data.session);
        else {
          setGate("login");
          message(
            "Se o cadastro foi aceito, você receberá um e-mail para confirmar o acesso. Depois, entre com sua senha.",
          );
        }
      } else if (view === "resend") {
        const { error } = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirect() } });
        if (error) throw error;
        message(
          "Se a conta ainda precisar de confirmação, enviaremos um novo e-mail. Abra apenas o link mais recente.",
        );
      } else if (view === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirect() });
        if (error) throw error;
        message("Se houver uma conta com esse e-mail, enviaremos um link de recuperação. Confira também o spam.");
      } else if (view === "reset") {
        const { data, error } = await client.auth.updateUser({ password });
        if (error) throw error;
        // Senha trocada: encerra as sessões abertas em outros aparelhos (quem tinha a senha antiga sai).
        try {
          await client.auth.signOut({ scope: "others" });
        } catch (_) {}
        recovery = false;
        user = null;
        form.reset();
        const { data: current } = await client.auth.getSession();
        await handleSession("SIGNED_IN", current.session);
        toast("Senha atualizada.");
      }
    } catch (error) {
      message(errorText(error), true);
    } finally {
      button.disabled = false;
    }
  }
  // Senha forte o bastante: letras e números, fora das senhas mais comuns e sem o próprio e-mail.
  const commonPasswords = ["12345678", "123456789", "1234567890", "password", "senha123", "senha1234", "qwerty123", "abc12345", "11111111", "00000000", "87654321", "brasil123", "mudar123", "admin123", "iloveyou", "12341234", "a1b2c3d4"];
  function passwordProblem(password, email) {
    const lower = password.toLowerCase(),
      local = String(email || "").split("@")[0].toLowerCase();
    if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) return "Use letras e números na senha (por exemplo, uma palavra com alguns números).";
    if (commonPasswords.includes(lower) || /^(.)\1+$/.test(password)) return "Essa senha é muito comum. Escolha outra, mais difícil de adivinhar.";
    if (local.length >= 4 && lower.includes(local)) return "Não use o seu e-mail dentro da senha.";
    return "";
  }
  // Espera progressiva depois de 5 senhas erradas em 15 minutos neste navegador
  // (o servidor do Supabase também limita tentativas por endereço).
  const guardKey = "vertice-login-guard";
  function loginGuard(next) {
    try {
      if (next) localStorage.setItem(guardKey, JSON.stringify(next));
      const list = JSON.parse(localStorage.getItem(guardKey) || "[]");
      return Array.isArray(list) ? list.filter((t) => Number.isFinite(t) && Date.now() - t < 900000) : [];
    } catch (_) {
      return [];
    }
  }
  function loginFailed() {
    loginGuard([...loginGuard(), Date.now()].slice(-20));
  }
  function loginWait() {
    const fails = loginGuard();
    if (fails.length < 5) return 0;
    const delay = Math.min(900, 30 * 2 ** (fails.length - 5)),
      left = Math.ceil((fails[fails.length - 1] + delay * 1000 - Date.now()) / 1000);
    return left > 0 ? left : 0;
  }
  async function logout(scope = "local") {
    if (
      store?.snapshot().dirty &&
      !(await store.flush()) &&
      !confirm(
        "Existem alterações ainda não enviadas. Elas ficarão neste dispositivo, nesta conta. Quer sair mesmo assim?",
      )
    )
      return;
    generation++;
    store?.stop();
    store = null;
    user = null;
    verifiedOwner = false;
    verifiedFounder = false;
    ready = false;
    if (typeof resetWorkspaceContext === "function") resetWorkspaceContext();
    state = blank();
    node("#dialog").close();
    setGate("login");
    if (client) {
      const { error } = await client.auth.signOut({ scope });
      if (error) {
        try {
          localStorage.removeItem("vertice-auth-session-v1");
        } catch (e) {}
        message(
          "A sessão deste dispositivo foi encerrada. O serviço online não confirmou a revogação; confira a conexão.",
          true,
        );
      }
    }
  }
  async function action(name) {
    try {
      if (name === "retry-data") {
        if (!client) return;
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (!data.session) {
          setGate("login");
          message("Sua sessão terminou. Entre novamente para continuar.", true);
          return;
        }
        await handleSession("SIGNED_IN", data.session);
      } else if (name === "local") enterLocal();
      else if (name === "open") {
        if (mode === "cloud" && ready) {
          view = "settings";
          render();
        } else {
          setGate("login");
          if (client) {
            const { data, error } = await client.auth.getSession();
            if (error) throw error;
            if (data.session) await handleSession("SIGNED_IN", data.session);
          }
        }
      } else if (name === "logout") await logout();
      else if (name === "logout-all") {
        if (confirm("Sair desta conta em todos os aparelhos (computador, celular e outros navegadores)?")) await logout("global");
      }
      else if (name === "sync") {
        if (!store) return;
        const s = store.snapshot();
        if (s.dirty) await store.flush();
        else await store.reload();
      } else if (name === "load-remote") {
        if (
          store &&
          confirm(
            "Carregar a versão online? As alterações não enviadas deste dispositivo serão substituídas. Exporte um backup antes, se quiser preservá-las.",
          )
        )
          await store.reload({ discardLocal: true });
      } else if (name === "keep-local") {
        if (
          store &&
          confirm("Usar suas alterações deste dispositivo e substituir a versão que está online nesta conta?")
        )
          await store.keepLocal();
      } else if (name === "export")
        download("vertice-backup-" + today() + ".json", JSON.stringify(state, null, 2), "application/json");
      else if (name === "import-local") {
        if (mode !== "cloud" || !ready) return;
        const raw = localStorage.getItem(KEY),
          value = raw ? JSON.parse(raw) : null;
        if (!Finance.valid(value)) {
          toast(
            "Não encontramos dados locais válidos neste navegador. Você também pode restaurar um arquivo de backup.",
          );
          return;
        }
        if (
          confirm(
            "Copiar os dados do modo local para a conta " +
              user.email +
              "? Isso substitui os registros atuais desta conta.",
          )
        ) {
          state = upgradeState(value);
          commit("Dados locais importados para esta conta.");
        }
      } else if (name === "toggle-password") {
        const input = node("#auth-password");
        input.type = input.type === "password" ? "text" : "password";
        const button = node('[data-account="toggle-password"]');
        if (button) {
          button.textContent = input.type === "password" ? "Mostrar" : "Ocultar";
          button.setAttribute("aria-pressed", String(input.type === "text"));
        }
      }
    } catch (error) {
      if (mode === "gate") message(errorText(error), true);
      else toast(errorText(error));
    }
  }
  // Cartão de sucesso depois do link de confirmação do e-mail.
  function showConfirmed(kind) {
    if (typeof document.createElement !== "function") return;
    node(".confirm-card")?.remove();
    // <dialog> aberto por último fica por cima da escolha de visual da primeira entrada.
    const box = document.createElement("dialog");
    box.className = "confirm-card";
    box.setAttribute("aria-labelledby", "confirm-title");
    const title = kind === "email_change" ? "E-mail atualizado!" : "E-mail confirmado!";
    const text =
      kind === "email_change"
        ? "Seu novo e-mail já está valendo para entrar no Vértice."
        : "Sua conta do Vértice está pronta. O que você registrar fica salvo online e aparece em qualquer aparelho.";
    box.innerHTML = `<div class="confirm-inner"><span class="confirm-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><h2 id="confirm-title">${safe(title)}</h2><p>${safe(text)}</p><button type="button" class="btn primary">Começar</button></div>`;
    const close = () => {
      if (box.open) box.close();
      box.remove();
    };
    box.querySelector("button").addEventListener("click", close);
    box.addEventListener("cancel", close);
    box.addEventListener("click", (e) => {
      if (e.target === box) close();
    });
    document.body.appendChild(box);
    if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
    box.querySelector("button").focus();
  }
  // Painel de usuários: só o dono. O servidor confere de novo a permissão antes de devolver qualquer dado.
  async function adminUsers() {
    if (!(mode === "cloud" && ready && verifiedOwner && client)) throw new Error("VERTICE_NOT_OWNER");
    const { data, error } = await client.rpc("vertice_admin_users");
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }
  function panel() {
    const cloud = mode === "cloud" && user;
    const name = cloud ? String(user.user_metadata?.display_name || user.email?.split("@")[0] || "Minha conta").slice(0, 60) : "";
    return `<article class="panel account-card"><div class="account-id"><span class="avatar lg" data-me-avatar>${cloud ? safe(name.slice(0, 2).toUpperCase()) : "EU"}</span><div><h3>${cloud ? safe(name) : "Você está sem conta"}${cloud && verifiedFounder ? ' <span class="founder-badge">Fundador</span>' : ""}</h3><p class="muted">${cloud ? safe(user.email) : "Os dados ficam só neste navegador. Com uma conta, ficam salvos online e aparecem em qualquer aparelho."}</p></div></div><div class="row-actions">${cloud ? '<button class="btn" data-account="sync">Sincronizar agora</button><button class="btn ghost" data-account="import-local">Trazer dados do modo sem conta</button><button class="btn ghost" data-account="logout">Sair da conta</button><button class="btn ghost" data-account="logout-all">Sair de todos os aparelhos</button>' : '<button class="btn primary" data-account="open">Entrar ou criar conta</button>'}</div></article>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-account],[data-auth-view]");
    if (!b) return;
    if (b.dataset.authView) {
      callbackNotice = null;
      setGate(b.dataset.authView);
      return;
    }
    action(b.dataset.account);
  });
  window.addEventListener("online", () => {
    if (store) {
      const s = store.snapshot();
      if (s.dirty) store.flush();
      else store.reload().catch(() => {});
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (store?.snapshot().dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && store && !store.snapshot().dirty) store.reload().catch(() => {});
  });
  return {
    start,
    saveState,
    panel,
    errorText,
    get email() {
      return mode === "cloud" && user ? String(user.email || "") : "";
    },
    get displayName() {
      return mode === "cloud" && user
        ? String(user.user_metadata?.display_name || user.email?.split("@")[0] || "").slice(0, 60)
        : "";
    },
    adminUsers,
    get isFounder() {
      return mode === "cloud" && ready && verifiedFounder;
    },
    get canUseShifts() {
      return mode === "cloud" && ready && verifiedOwner;
    },
    get mode() {
      return mode;
    },
    get ready() {
      return ready;
    },
  };
})();
