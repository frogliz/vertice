# Colocar o Vértice no ar com domínio próprio

Custo: **domínio .com.br ~R$ 40 por ano** (registro.br). Hospedagem do site e banco: **R$ 0** (Cloudflare Pages + Supabase grátis).

## 1. Domínio
1. Compre o domínio em https://registro.br (ex.: `vertice.app.br` ou `seunome.com.br`).
2. Crie conta grátis na Cloudflare, clique em **Adicionar site**, digite o domínio e escolha o plano **Free**.
3. A Cloudflare mostra 2 servidores DNS. No registro.br, em **DNS > Alterar servidores DNS**, cole os dois. Leva de 1 a 24 h.

## 2. Site (Cloudflare Pages)
1. Cloudflare > **Workers e Pages > Criar > Pages > Conectar ao Git** > escolha `frogliz/vertice`.
2. Configuração: comando de build `node build-web.cjs`, pasta de saída `dist`, variável `NODE_VERSION` = `22`.
3. Depois de publicado: **Domínios personalizados > Configurar** > seu domínio.
4. Com o site novo funcionando, deixe o repositório **privado** (GitHub > Settings > Danger Zone > Change visibility) e desligue o GitHub Pages (Settings > Pages). A Cloudflare continua lendo o repositório privado.

## 3. Supabase (obrigatório, senão login quebra)
Painel do projeto `kdngcqztmimqzwckwzje`:
- **Authentication > URL Configuration**: Site URL = `https://SEUDOMINIO.com.br` e, em Redirect URLs, `https://SEUDOMINIO.com.br/**`. Sem isso, e-mail de confirmação e de nova senha abrem no endereço antigo.
- **Authentication > SMTP**: configure um envio próprio (Resend ou Brevo, grátis). O envio padrão do Supabase manda pouquíssimos e-mails por hora: com clientes novos, a confirmação de conta deixa de chegar.
- **Authentication > Rate Limits**: deixe os limites padrão ligados (protegem contra criação de contas em massa).

## 4. Trocar o endereço no código
Em `index.html`, troque `https://frogliz.github.io/vertice/` (og:url e og:image) pelo seu domínio. Em `privacidade.html`, preencha o e-mail de contato e o CNPJ do MEI.

## Mudar para VPS depois
A pasta `dist/` é o site inteiro. Num VPS: instale Nginx, copie `dist/` para `/var/www/vertice`, use `vps/nginx.conf` e rode o certbot para o HTTPS. O banco continua no Supabase, então nenhum dado precisa ser migrado. Migrar o banco para o VPS é uma etapa separada, com backup verificado antes.
