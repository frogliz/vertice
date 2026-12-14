const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
let count = 0;
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function test(name, fn) {
  await fn();
  count++;
  console.log("OK " + name);
}
function setup(initial = null) {
  const nodes = new Map(),
    saved = new Map(),
    listeners = {},
    dataByUser = new Map();
  let session = initial,
    authListener,
    signups = 0,
    resetRequests = 0;
  const get = (key) => {
    if (!nodes.has(key))
      nodes.set(key, {
        innerHTML: "",
        textContent: "",
        value: "",
        style: {},
        hidden: false,
        dataset: {},
        classList: { toggle() {}, add() {}, remove() {} },
        listeners: {},
        addEventListener(n, fn) {
          this.listeners[n] = fn;
        },
        setAttribute() {},
        close() {},
        showModal() {},
        querySelector: () => get("#submit"),
        reset() {
          this.resetCount = (this.resetCount || 0) + 1;
        },
      });
    return nodes.get(key);
  };
  const sdk = {
    auth: {
      onAuthStateChange: (fn) => {
        authListener = fn;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: session?.user || null }, error: null }),
      signInWithPassword: async ({ email, password }) => {
        if (password !== "correct-password") return { error: { code: "invalid_credentials" } };
        session = { user: { id: email, email, user_metadata: { display_name: "<b>Nome</b>" } } };
        return { data: { session }, error: null };
      },
      signUp: async () => {
        signups++;
        return { data: { session: null }, error: null };
      },
      resetPasswordForEmail: async () => {
        resetRequests++;
        return { error: null };
      },
      updateUser: async () => ({ data: { user: session?.user }, error: null }),
      signOut: async (opts) => {
        (globalThis.__signOutScopes ||= []).push(opts?.scope || "global");
        if (opts?.scope !== "others") session = null;
        return { error: null };
      },
    },
    from: () => ({
      select: () => ({
        eq: (_key, id) => ({ maybeSingle: async () => ({ data: dataByUser.get(id) || null, error: null }) }),
      }),
    }),
    rpc: async (_name, args) => {
      if (args.p_owner !== session?.user.id) return { error: { code: "42501" } };
      const rev = dataByUser.get(args.p_owner)?.revision || 0;
      if (rev !== args.p_expected_revision) return { error: { code: "40001" } };
      dataByUser.set(args.p_owner, { payload: args.p_payload, revision: rev + 1 });
      return { data: [{ revision: rev + 1 }], error: null };
    },
  };
  const document = {
    documentElement: { dataset: {}, style: { setProperty() {} } },
    body: { dataset: {} },
    querySelector: get,
    querySelectorAll: () => [],
    addEventListener: (name, fn) => (listeners[name] ||= []).push(fn),
    hidden: false,
  };
  const c = {
    document,
    console,
    URL,
    URLSearchParams,
    location: { href: "https://example.com/vertice/", hash: "" },
    localStorage: {
      getItem: (k) => saved.get(k) || null,
      setItem: (k, v) => saved.set(k, v),
      removeItem: (k) => saved.delete(k),
    },
    setTimeout,
    clearTimeout,
    FormData: class {
      constructor(target) {
        this.values = target.values;
      }
      get(k) {
        return this.values[k] ?? null;
      }
    },
    confirm: () => true,
  };
  c.window = c;
  c.window.addEventListener = () => {};
  c.window.VERTICE_CONFIG = {
    supabaseUrl: "https://example.supabase.co",
    supabasePublishableKey: "sb_publishable_test",
  };
  c.window.supabase = { createClient: () => sdk };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(__dirname + "/appearance-model.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/theme.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/catalog.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/security.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/shared-engine.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/engine.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/cloud-store.js", "utf8"), c);
  vm.runInContext(
    `const KEY='vertice-financas-v1';let state;let storageFailed=false;let view='overview';const blank=()=>({version:1,entries:[],shifts:[],shiftPaid:[],holidays:[],paid:{},goals:[],budget:0});state=blank();function upgradeState(s){return s}function render(){}function toast(){}function download(){}function today(){return '2026-10-23'}function commit(){Account.saveState(state)}`,
    c,
  );
  vm.runInContext(fs.readFileSync(__dirname + "/auth-errors.js", "utf8"), c);
  vm.runInContext(fs.readFileSync(__dirname + "/auth.js", "utf8"), c);
  const run = (code) => vm.runInContext(code, c),
    click = async (data) => {
      for (const listener of listeners.click || []) listener({ target: { closest: () => ({ dataset: data }) } });
      await tick();
      await tick();
    },
    submit = (values) =>
      get("#auth-form").listeners.submit({
        preventDefault() {},
        target: { values, querySelector: () => get("#submit"), reset() {} },
      });
  return {
    run,
    get,
    saved,
    document,
    click,
    submit,
    start: () => run("Account.start()"),
    dataByUser,
    sdk,
    context: c,
    counts: () => ({ signups, resetRequests }),
    emit: async (event, newSession) => {
      session = newSession;
      authListener(event, newSession);
      await new Promise((r) => setTimeout(r, 10));
    },
  };
}
(async () => {
  await test("Sem sessão o painel permanece atrás da tela de acesso", async () => {
    const c = setup();
    await c.start();
    assert.equal(c.document.body.dataset.auth, "gate");
    assert.equal(c.run("Account.ready"), false);
  });
  await test("Login incorreto mostra mensagem e não abre registros", async () => {
    const c = setup();
    await c.start();
    await c.submit({ email: "alice@example.com", password: "wrong" });
    assert.ok(c.get("#auth-message").textContent.includes("incorretos"));
    assert.equal(c.document.body.dataset.auth, "gate");
  });
  await test("Cadastro valida confirmação da senha antes de chamar o servidor", async () => {
    const c = setup();
    await c.start();
    await c.click({ authView: "signup" });
    await c.submit({ name: "Alice", email: "alice@example.com", password: "12345678", confirmation: "87654321" });
    assert.equal(c.counts().signups, 0);
    assert.ok(c.get("#auth-message").textContent.includes("mesma senha"));
  });
  await test("Cadastro sem sessão pede confirmação e não simula login", async () => {
    const c = setup();
    await c.start();
    await c.click({ authView: "signup" });
    await c.submit({ name: "Alice", email: "alice@example.com", password: "Girassol2026", confirmation: "Girassol2026" });
    assert.equal(c.counts().signups, 1);
    assert.equal(c.document.body.dataset.auth, "gate");
    assert.ok(c.get("#auth-message").textContent.includes("confirmar"));
  });
  await test("Conta autenticada salva online com sua própria identidade", async () => {
    const c = setup();
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.equal(c.document.body.dataset.auth, "cloud");
    assert.ok(c.get(".profile-text").innerHTML.includes("&lt;b&gt;"));
    c.run("state.budget=12000;Account.saveState(state)");
    await c.click({ account: "sync" });
    assert.equal(c.dataByUser.get("alice@example.com").payload.budget, 12000);
    await c.click({ account: "logout" });
    assert.equal(c.document.body.dataset.auth, "gate");
    assert.equal(c.run("state.budget"), 0);
  });
  await test("Trocar de conta não herda dados nem dados locais do dispositivo", async () => {
    const c = setup();
    c.saved.set(
      "vertice-financas-v1",
      JSON.stringify({
        version: 1,
        entries: [],
        shifts: [],
        shiftPaid: [],
        holidays: [],
        paid: {},
        goals: [],
        budget: 99999,
      }),
    );
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    c.run("state.budget=10000;Account.saveState(state)");
    await c.click({ account: "sync" });
    await c.click({ account: "logout" });
    await c.submit({ email: "bob@example.com", password: "correct-password" });
    assert.equal(c.run("state.budget"), 0);
    assert.ok(!c.dataByUser.has("bob@example.com"));
    await c.click({ account: "logout" });
  });
  await test("Modo local é explícito e grava sem criar conta online", async () => {
    const c = setup();
    await c.start();
    await c.click({ account: "local" });
    assert.equal(c.document.body.dataset.auth, "local");
    c.run("state.budget=100;Account.saveState(state)");
    assert.equal(JSON.parse(c.saved.get("vertice-financas-v1")).budget, 100);
    assert.equal(c.dataByUser.size, 0);
  });
  await test("Recuperação solicita e-mail sem revelar se a conta existe", async () => {
    const c = setup();
    await c.start();
    await c.click({ authView: "forgot" });
    await c.submit({ email: "alice@example.com" });
    assert.equal(c.counts().resetRequests, 1);
    assert.ok(c.get("#auth-message").textContent.includes("Se houver uma conta"));
  });
  await test("Bloqueio de cota é exibido como indisponibilidade real", async () => {
    const c = setup();
    assert.ok(
      c.run("Account.errorText({message:'Service restricted exceed_storage_size_quota'})").includes("liberar a cota"),
    );
  });
  await test("Link de recuperação abre a escolha de senha e conclui com a conta correta", async () => {
    const c = setup();
    await c.start();
    await c.emit("PASSWORD_RECOVERY", {
      user: { id: "alice@example.com", email: "alice@example.com", user_metadata: {} },
    });
    assert.ok(c.get("#auth-title").textContent.includes("nova senha"));
    globalThis.__signOutScopes = [];
    await c.submit({ password: "nova-senha-2026", confirmation: "nova-senha-2026" });
    assert.ok(globalThis.__signOutScopes.includes("others"), "troca de senha encerra as outras sessões");
    assert.equal(c.document.body.dataset.auth, "cloud");
    assert.equal(c.run("Account.ready"), true);
    await c.click({ account: "logout" });
  });
  await test("Senha fraca é recusada antes de ir para o servidor", async () => {
    const c = setup();
    await c.start();
    await c.click({ authView: "signup" });
    for (const pw of ["12345678", "senhasemnumero", "11111111"]) {
      await c.submit({ name: "Alice", email: "alice@example.com", password: pw, confirmation: pw });
      assert.equal(c.counts().signups, 0, pw);
    }
    await c.submit({ name: "Alice", email: "alicesilva@example.com", password: "alicesilva9", confirmation: "alicesilva9" });
    assert.equal(c.counts().signups, 0);
    assert.ok(c.get("#auth-message").textContent.includes("e-mail"));
  });
  await test("Depois de 5 senhas erradas o login espera antes de tentar de novo", async () => {
    const c = setup();
    await c.start();
    for (let i = 0; i < 5; i++) await c.submit({ email: "alice@example.com", password: "errada" + i });
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.ok(c.get("#auth-message").textContent.includes("aguarde"));
    assert.notEqual(c.document.body.dataset.auth, "cloud");
  });
  await test("Sair de todos os aparelhos encerra a sessão em todo lugar", async () => {
    const c = setup();
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    globalThis.__signOutScopes = [];
    c.run("globalThis.confirm = () => true");
    await c.click({ account: "logout-all" });
    assert.deepEqual(globalThis.__signOutScopes, ["global"]);
    assert.equal(c.document.body.dataset.auth, "gate");
  });
  await test("Sessão confirmada não é confundida com senha errada quando falta tabela", async () => {
    const c = setup();
    c.sdk.from = () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "PGRST205" } }) }) }),
    });
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.ok(c.get("#auth-title").textContent.includes("Conta acessada"));
    assert.ok(c.get("#auth-message").textContent.includes("banco do Vértice"));
    assert.ok(c.get("#auth-form").innerHTML.includes("retry-data"));
    assert.equal(c.run("Account.ready"), false);
    c.sdk.from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) });
    await c.click({ account: "retry-data" });
    assert.equal(c.document.body.dataset.auth, "cloud");
    await c.click({ account: "logout" });
  });
  await test("Link expirado na URL mostra diagnóstico sem renderizar texto não confiável", async () => {
    const c = setup();
    c.context.location.href =
      "https://example.com/vertice/#error=access_denied&error_code=otp_expired&error_description=%3Cscript%3E";
    await c.start();
    assert.ok(c.get("#auth-message").textContent.includes("expirou"));
    assert.ok(!c.get("#auth-message").textContent.includes("<script>"));
  });
  await test("Reenvio de confirmação preserva o endereço de retorno do site", async () => {
    const c = setup();
    let request;
    c.sdk.auth.resend = async (args) => {
      request = args;
      return { error: null };
    };
    await c.start();
    await c.click({ authView: "resend" });
    await c.submit({ email: "alice@example.com" });
    assert.equal(request.type, "signup");
    assert.equal(request.options.emailRedirectTo, "https://example.com/vertice/");
    assert.ok(c.get("#auth-message").textContent.includes("mais recente"));
  });
  await test("Permissão negada e tabela ausente têm explicações diferentes", async () => {
    const c = setup();
    assert.ok(c.run("Account.errorText({code:'42501'})").includes("permissões"));
    assert.ok(c.run("Account.errorText({code:'PGRST202'})").includes("script de configuração"));
  });
  await test("Eventos repetidos de login compartilham o carregamento em andamento", async () => {
    const session = { user: { id: "alice", email: "alice@example.com", user_metadata: {} } },
      c = setup(session);
    let reads = 0,
      release;
    c.sdk.from = () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => {
            reads++;
            return new Promise((r) => (release = r));
          },
        }),
      }),
    });
    const starting = c.start();
    await tick();
    await c.emit("SIGNED_IN", session);
    assert.equal(reads, 1);
    release({ data: null, error: null });
    await starting;
    assert.equal(c.run("Account.ready"), true);
    c.run("state.budget=4321;Account.saveState(state)");
    await c.emit("SIGNED_IN", session);
    assert.equal(c.run("state.budget"), 4321);
    await c.click({ account: "logout" });
  });
  await test("Reabrir a conta mantém o rascunho quando o envio falha", async () => {
    const c = setup();
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    c.sdk.rpc = async () => ({ error: { message: "offline" } });
    c.run("state.budget=7654;Account.saveState(state)");
    await c.click({ account: "logout" });
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.equal(c.run("state.budget"), 7654);
    await c.click({ account: "logout" });
  });
  await test("Plantões não são liberados por metadados editáveis ou sessão forjada", async () => {
    const c = setup({
      user: {
        id: "alice",
        email: "alice@example.com",
        user_metadata: { vertice_owner: true },
        app_metadata: { vertice_owner: true },
      },
    });
    c.sdk.auth.getUser = async () => ({ data: { user: { id: "alice", app_metadata: {} } }, error: null });
    await c.start();
    assert.equal(c.run("Account.canUseShifts"), false);
    await c.click({ account: "logout" });
  });
  await test("Plantões exigem proprietário confirmado pelo servidor e somem ao sair", async () => {
    const c = setup({ user: { id: "owner", email: "owner@example.com", app_metadata: { vertice_owner: true } } });
    await c.start();
    assert.equal(c.run("Account.canUseShifts"), true);
    await c.click({ account: "local" });
    assert.equal(c.run("Account.canUseShifts"), false);
    await c.click({ account: "logout" });
  });
  await test("Erro ao verificar proprietário mantém a função restrita", async () => {
    const c = setup({ user: { id: "owner", app_metadata: { vertice_owner: true } } });
    c.sdk.auth.getUser = async () => ({ data: { user: null }, error: { message: "offline" } });
    await c.start();
    assert.equal(c.run("Account.ready"), true);
    assert.equal(c.run("Account.canUseShifts"), false);
    await c.click({ account: "logout" });
  });
  await test("Atualizar token revoga a área do proprietário quando a permissão muda", async () => {
    const session = { user: { id: "owner", app_metadata: { vertice_owner: true } } },
      c = setup(session);
    await c.start();
    assert.equal(c.run("Account.canUseShifts"), true);
    c.sdk.auth.getUser = async () => ({ data: { user: { id: "owner", app_metadata: {} } }, error: null });
    await c.emit("TOKEN_REFRESHED", session);
    assert.equal(c.run("Account.canUseShifts"), false);
    await c.click({ account: "logout" });
  });
  await test("Fronteiras de autenticação limpam o contexto visual da conta anterior", async () => {
    const c = setup();
    let resets = 0;
    c.context.resetWorkspaceContext = () => {
      resets++;
    };
    await c.start();
    const before = resets;
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.ok(resets > before);
    const loggedIn = resets;
    await c.click({ account: "logout" });
    assert.ok(resets > loggedIn);
  });
  await test("Aparência escolhida é salva no payload da própria conta e recuperada após entrar", async () => {
    const c = setup();
    await c.start();
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    c.run("Appearance.set({style:'editorial',accent:'amber',density:'compact'})");
    await c.click({ account: "sync" });
    assert.equal(c.dataByUser.get("alice@example.com").payload.appearance.style, "editorial");
    await c.click({ account: "logout" });
    await c.submit({ email: "bob@example.com", password: "correct-password" });
    assert.equal(c.run("Appearance.get().style"), "fluid");
    await c.click({ account: "logout" });
    await c.submit({ email: "alice@example.com", password: "correct-password" });
    assert.equal(c.run("Appearance.get().style"), "editorial");
    assert.equal(c.run("Appearance.get().density"), "compact");
    await c.click({ account: "logout" });
  });
  await test("Link de confirmação do e-mail é reconhecido para mostrar o aviso de sucesso", async () => {
    const ctx = { URL, URLSearchParams };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(__dirname + "/auth-errors.js", "utf8"), ctx);
    const A = ctx.AuthErrors;
    assert.equal(A.confirmation("https://x.com/#access_token=a&type=signup"), "signup");
    assert.equal(A.confirmation("https://x.com/?type=email_change"), "email_change");
    assert.equal(A.confirmation("https://x.com/#access_token=a&type=recovery"), null);
    assert.equal(A.confirmation("https://x.com/#error=access_denied&error_code=otp_expired&type=signup"), null);
    assert.equal(A.confirmation("https://x.com/"), null);
  });
  console.log(`${count} verificações de contas passaram.`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
