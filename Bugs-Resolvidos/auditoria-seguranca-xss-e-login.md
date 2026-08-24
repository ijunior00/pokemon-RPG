# Auditoria de segurança — XSS jogador→mestre, DoS de login, superfície barata (ago/2026)

**Origem**: o mestre viu o [Strix](https://github.com/usestrix/strix) (pentester
autônomo com IA) e perguntou se ajudaria a achar/fechar fraquezas. Avaliação:
o Strix é bom mas exige Docker + API key de LLM paga, **não pode ser apontado à
produção** (Render free + Neon free, mesa ao vivo — pentest ativo queimaria a
cota do Neon e sujaria o banco), e — o decisivo — **dois agentes de exploração
já produziram um laudo (arquivo:linha) melhor que um scanner genérico faria sem
conhecer o código**. Decisão do mestre: **pular o Strix, corrigir os achados**,
e **focar só no que afeta a mesa atual** (uma mesa hoje; multi-mesa fica para
quando/se divulgar).

Continuação da [[Bugs-Resolvidos/auditoria-qa-exploits-client-side|auditoria de
exploits client-side]] (aquela fechou forja de estado; esta fecha o que sobrou e
é explorável **dentro** de uma mesa). PR de segurança, escopo "só mesa atual".

## Princípio que ficou claro

A rodada anterior blindou **decisões de estado** (dano/cura/captura derivados no
servidor). O que sobrou é **conteúdo**: texto livre do jogador que atravessa até
a **tela do mestre**. Regra gravada: *todo texto livre do usuário é sanitizado na
ENTRADA (servidor) e escapado na SAÍDA (cliente) — as duas, defesa em
profundidade; e ninguém confia no `innerHTML`.*

## Corrigido (escopo: mesa atual)

### 🔴 XSS armazenado jogador → sessão do mestre (o mais grave)
`note` de `/api/roll` (só truncava 120 chars) era renderizado cru via `innerHTML`
no dashboard do mestre (`master.js:1034`). Um jogador da própria mesa mandava
`<img src=x onerror=...>` e executava JS **na sessão do mestre** — e com ela vinha
reset de senha de jogador, dar item, deletar jogador (e, se a vítima fosse
`lusmar`, aprovar mestres). Não havia `escapeHtml` em lugar nenhum; mesma classe
em `nickname`, `trainer_name`, `npc.notes`, note da captura.

Correção em **duas camadas** (as duas, de propósito):
- **Cliente — `escapeHtml()`** novo em `static/js/app.js` (global, carregado
  antes de player/master.js), aplicado nas interpolações de dado de usuário em
  `innerHTML`: note da rolagem (`master.js:1034`), `trainer_name`
  (`master.js:1238`, `player.js:251`), `npc.notes` (`master.js:2092`), note da
  captura (`player.js:1874`). **Não** trocamos `innerHTML` por `textContent` nos
  cards ricos (perderia formatação) — só envolvemos as interpolações de dado.
- **Servidor — `_clean_text(s, maxlen)`** (`app.py`, depois de `_rate_limit`):
  remove `< >` na **entrada** de todo texto livre — note (`/api/roll`,
  `request-roll`, `give-item`, `give-pokemon`, `capture-test`, quest notes),
  nickname do time (`update_team`, `[:30]`), nome/notas/raça/background/
  especializações/proficiências do treinador (`update_trainer`, dict
  `_free_text` com maxlen por campo). **Esta é a correção-raiz**: fecha o vetor
  mesmo que algum `innerHTML` futuro esqueça de escapar.
- **CSP parcial** em `_security_headers`:
  `object-src 'none'; base-uri 'self'; frame-ancestors 'none'`.

### 🟠 DoS de login + enumeração de usuário (intra-mesa)
`/login` trancava **qualquer** conta por 10 min após 5 senhas erradas, com a
chave de lockout = **só `username`** → um jogador trancava o `lusmar` no meio da
sessão trocando de IP. E respondia "Conta bloqueada" antes de checar senha →
oráculo de enumeração.
- Chave de lockout `username` → **`(username, ip)`** (`_fail_key =
  f'{username.lower()}|{request.remote_addr}'`): atacante num IP não tranca o
  dono, que está em outro IP; brute-force de um IP continua barrado (+ rate-limit
  10/min por IP segue valendo).
- **Resposta sempre genérica** (`'Usuário ou senha incorretos'`) para bloqueado /
  senha errada / conta inexistente — mata o oráculo.

### 🟡 Superfície barata
- **Avatar** (`upload_avatar`): removida a exceção de `.jpg` — todo JPEG real
  começa com `\xff\xd8\xff`, então a exceção deixava passar conteúdo arbitrário
  com nome `.jpg` (só o `nosniff` segurava). Agora magic byte que não bate =
  rejeitado, para toda extensão.
- **`/logout` POST-only** (`@app.route(..., methods=['POST'])` + `<form>` no
  `base.html`): sob GET, um `<img src=".../logout">` deslogava o usuário
  (CSRF de logout).
- **Reset de senha do mestre**: mínimo 8 chars (era 4; consistência com o
  registro).

## Blindagem de processo + testes
- **Guard anti-produção no `tests/stress.py`**: aborta se `DATABASE_URL` não
  apontar para localhost/127.0.0.1/socket local (`STRESS_ALLOW_REMOTE=1` para
  forçar). Antes a única proteção contra rodar a suíte **destrutiva** contra
  produção era o docstring.
- Checks de regressão (seção Segurança): note com `<script>` chega sanitizado ao
  estado; lockout por IP + o dono não é trancado de outro IP + resposta genérica;
  `/logout` GET → 405; reset <8 → 400. Suíte **672/672**.
- Smoke Playwright: `<img onerror>` no note aparece **escapado** e **não** executa
  no dashboard do mestre. `bandit -r app.py database.py` sem findings de alta
  severidade.

## Deferido com justificativa (NÃO é bug aberto — fazer AO DIVULGAR)

O grande balde é **isolamento multi-mesa**: só vira risco real com **mais de uma
mesa**, e hoje há uma. Baratos de fechar (adicionar o guard `table_id` que a
rota-irmã de grupo já tem em `app.py:2558`), mas sem valor agora:
- `A1` `/master/tournament/<id>/bracket` sem guard de mesa;
- `A2` force-end PvP sem escopo de mesa;
- `A3/A4` force-npc e `group_battle_action` sem escopo;
- `A5` `/api/players` cross-tenant;
- `A6/C2` PvP + aposta cross-mesa.

Outros deferidos:
- **CSP estrito** (`script-src`): 139 `onclick` inline + scripts inline nos
  templates → refatoração grande. Já está no [[Backlog-Ideias]] ("CSP estrito
  quando divulgar"). O XSS em si já está fechado por `_clean_text` + `escapeHtml`.
- **CI/SAST**: `bandit` roda como sanity manual; montar CI é follow-up (o app é
  auto-deploy do `main`).
- **`manual_roll`** (`/api/roll` com `kind` físico): é a feature "dado físico" —
  by design, não bug.
- Crescimento ilimitado de `_rate_store`/`_login_fails` em memória: baixo (some no
  restart frequente do free tier).

## SQL injection ≈ zero (constatado — não mexer)
Todas as queries são parametrizadas; estado de jogo escopado por `_tid()`.

Detalhe completo no plano
`.claude/plans/como-seria-um-sistema-indexed-raccoon.md`.
