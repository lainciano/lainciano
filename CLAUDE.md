# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal portfolio site for Lain (Luciano Rodrigues) — Next.js 16 (App Router) + React 19 + TypeScript, 100% file-based content (MDX + JSON), no database. Dark editorial theme, GSAP/Lenis motion, View Transitions between routes. Content and copy are in Portuguese (pt-BR); code identifiers are in English.

## Work in progress — "Cripta" redesign

**Passagem de conta (09/12/2026): comece por `docs/superpowers/HANDOFF-2026-12-09-troca-de-conta.md`** (estado de 09/12, testes que falham, o que falta, artefatos e suas cópias locais). Depois `docs/superpowers/JOGO-INDEX.md`.

A full redesign (gothic/brutal/hacker, gamified, GSAP + Three.js + Matter.js, WebAudio) was approved on 2026-10-08 and is being implemented in phases. **Before changing any UI, read `docs/superpowers/HANDOFF-cripta.md`** — it points to the spec (`docs/superpowers/specs/2026-10-08-portfolio-cripta-design.md`), the Phase 1 plan, the phase roadmap and the approved prototype (local copy under `docs/superpowers/specs/assets/cripta/`). Estado (2026-10-20): Fases 1–8 em produção (`main`, PR #3; remoto `lainciano/lainciano`). O ranking de produção usa um banco Upstash gratuito só dele (sem cartão; no limite do plano a API fecha em 503 e o jogo segue), com `RANKING_SECRET`/`ADMIN_TOKEN`/`KV_REST_API_*` só no ambiente `production`. Falta: checagens em dispositivo real. Redesign v2 entrou; o Limiar (intro v2) saiu em 07/12 para a entrada do computador da portaria (feedback em `docs/superpowers/feedback-redesign-v2-2026-10-17.md`). Etapa atual (2026-12-06, branch `feat/episodio-1`): o **jogo da Cripta** (`src/game/`, desligado por padrão, `?jogo=1`) virou o **Episódio 1 "A reserva" no Grande Hotel das Águas** em alta fidelidade (specs `docs/superpowers/specs/2026-12-05-{episodio-1-design,transplante-alta-fidelidade,espinha-ciclo-design}.md`; roteiro dos marcos `plans/2026-12-05-episodio-1-roteiro.md`; T0–T6 feitos, com revisão de beta tester; ledgers `.superpowers/sdd/2026-12-0*-t*`). O PSX, o celular e a camada Antessala da 1B saíram (T4). **REGRA VISUAL (dono, 06/12): o nível gráfico nunca fica abaixo da prova B2 e da Antessala completa** (os artefatos não existem mais no claude.ai; valem as cópias em `docs/superpowers/specs/assets/cripta/{prova-b2,antessala-hd}/`); nada visual é dado como pronto sem foto lado a lado com elas no nível alto. **Organização (06/12): o jogo inteiro é feito em frentes por disciplina (F1 pós/luz/efeitos/animações, F2 mapa e estruturas, F3 objetos e itens, F4 personagens, F5 puzzles e interações, F6 som, F7 textos do dono, QA juiz visual), cada uma em sessão e worktree próprios; ver `docs/superpowers/FRENTES.md`.** **Visual abaixo da régua (06/12):** o dono avaliou o jogo em ~30% da prova B; antes de qualquer trabalho visual leia `docs/superpowers/AUDITORIA-2026-12-06-motor-prova-b.md` (o que falta no motor, ordem M1–M7 com foto lado a lado com `specs/assets/cripta/antessala-hd/`). O **Episódio 2 "Hóspedes"** (a ala dos quartos, camada `ala`, pausado até o M3) foi feito em one-shot sobre spec e plano em RASCUNHO (`specs|plans/2026-12-06-episodio-2-*`; decisões tomadas sem o dono nos `Ruling:` do ledger `.superpowers/sdd/2026-12-06-episodio-2/`; Q1–Q8 da spec esperam o dono). A Fase 2 (Relicário) foi absorvida pela espinha (Episódio 3). Índice e checklist mestre: `docs/superpowers/JOGO-INDEX.md`. Metas de performance não atingidas: JS inicial 207–216 KB gzip (meta 180) e LCP simulado ~2,4–3,3 s (meta 2,5; o piso não vem do JS). Those docs live in the gitignored `docs/` folder (local only). Where the spec conflicts with this file (e.g. the Upstash Redis exception for the ranking, the removal of the route banner/Loader), the spec wins.

## Commands

Package manager is **pnpm** (pinned via `packageManager` in `package.json`; migrated from npm — do not reintroduce `package-lock.json`).

```bash
pnpm dev      # start dev server
pnpm build    # production build
pnpm start    # serve production build
pnpm lint     # eslint (eslint-config-next core-web-vitals + typescript)
pnpm test     # vitest
```

Tests run with Vitest (`pnpm test`). There is no `typecheck` script — use `pnpm exec tsc --noEmit` if type-checking is needed standalone.

## Architecture

### Content layer (no DB, no CMS)

All content is file-based, versioned in git. See `docs/data-layer.md` for full detail.

| Type | Location | Read via |
|---|---|---|
| Site config (name, tagline, email, social links) | `content/site.json` | `getSiteSettings()` in `src/lib/content/site.ts` |
| Projects | `content/projects/*.mdx` (frontmatter + MDX body) | `getProjects()`, `getProjectBySlug()` in `src/lib/content/projects.ts` |
| Blog posts | `content/posts/*.mdx` | `getPosts()`, `getPostBySlug()` in `src/lib/content/posts.ts` |

- Frontmatter is parsed with `gray-matter` (`src/lib/content/mdx.ts`) and validated against Zod schemas in `src/lib/content/schemas.ts` (`projectFrontmatterSchema`, `postFrontmatterSchema`).
- Routes `/work/[slug]` and `/blog/[slug]` use `generateStaticParams()` against these MDX files — pure SSG, no ISR.
- New content = add/edit `.mdx` (and image in `public/images/`) → commit → redeploy. There is no runtime content API.
- Never hardcode data in components — it belongs in `content/` or a typed content source.

### UI copy — separate from MDX content

System/UI copy (labels, headings, microcopy, CTA text) is centralized in `src/lib/content/copy.ts`, distinct from the MDX content layer above. New user-facing strings go there, not hardcoded in JSX — see `docs/content-system.md` for voice/tone, terminology, and capitalization rules. MDX body copy (post/project prose) stays in the `content/` frontmatter+body files instead.

### Design system — token-driven CSS

`src/app/globals.css` is the single source of truth for design tokens (`:root` + Tailwind v4 `@theme inline`): color, spacing (`--space-*`), motion durations/easings, z-index layers, border radius, typography scale. Full reference: `docs/design-system.md`.

- **Never hardcode a color, spacing, duration, or z-index value in a component** — add/use a token instead. If a value repeats in 2+ places, it should become a token.
- Per-route accent color override happens via `data-accent-color`/inline `--color-accent` on the route wrapper, not by hardcoding hex per component.
- Do **not** add new `--spacing-{xs,sm,md,lg,xl,2xl}` names to `@theme` — they collide with Tailwind's built-in size scale and silently break `max-w-*` utilities. Only `--spacing-section` (→ `py-section`) is exposed as a named Tailwind utility; other spacing tokens are used as raw CSS vars (`gap-[var(--space-lg)]`).
- Two type families: Instrument Serif (editorial headings) and Geist (display/body). Section/page headings are always serif; card titles are Geist bold uppercase — don't mix.
- Every interactive element needs `focus-visible` via the `.focus-ring` utility class.
- Respect `prefers-reduced-motion`: disable marquee, parallax, scroll-scrub, and long loader animations when set.

### Animation stack

- **GSAP** (`+ ScrollTrigger`, `@gsap/react`) for scroll-driven timelines, stagger, parallax — timelines live in `src/animations/*.ts`, one file per effect (e.g. `servicesStack.ts`).
- Núcleo de interação em `src/interaction/` (cursor, som WebAudio, relíquias, HUD, modo leitura). Salas em `src/rooms/` (Ruína na Home, Gravura no Sobre, Relicário em /work, Câmara nos cases): ilhas client pequenas sobre HTML do servidor; `three` e `matter-js` só em `src/rooms/*/scene.ts`/`world.ts`, carregados por `import()`, nunca no JS inicial — as cenas do Relicário e da Câmara só nascem na primeira intenção de uso (`useIntentReady`: ponteiro, toque, foco ou 8 s após o `load`; com a entrada aberta esse prazo só arma depois que ela fecha), para não pesar no TBT. Elementos que seguem o cursor são `position: fixed` normais em portal (nunca popover); o GSAP anima só um filho interno. Loops no `gsap.ticker`, no máx. 2 contextos WebGL (`src/rooms/shared/webgl.ts`). Spec: `docs/superpowers/specs/2026-10-08-portfolio-cripta-design.md`.
- **Entrada (o computador da portaria)** (`src/entrada/`; spec `docs/superpowers/specs/2026-12-07-entrada-tela-design.md`, catálogo exato `2026-12-07-entrada-tela-referencia.md`; substituiu o Limiar em 07/12): **o artefato A (privado do dono; a fonte está em `docs/superpowers/specs/assets/cripta/entrada/a-tela/`) é a fonte PRINCIPAL de arte e design e se segue à risca**; a única troca de arte é o fundo, que é a portaria do jogo. A casca `Entrada.tsx` (`<dialog id="entrada">` com a imagem leve em CSS e os dois botões reais no HTML do servidor) fica no JS inicial e o `ENTRADA_BOOT_SCRIPT` (`src/interaction/boot.ts`) a abre antes da hidratação só em `/`, uma vez por aba (`sessionStorage` `lainciano:entrada:v1`), nunca para robô/webdriver, link do jogo (`?jogo=`), `?entrada=0`, modo leitura ou aparelho fraco; `?entrada=1` força (e2e e fotos). O 3D é `src/entrada/tela/` (cópia dos módulos do artefato; `mount.js` = o `main.js` dele com escopo no diálogo e desmontagem), carregado por `import()` só com o diálogo aberto; não "conserte" nada ali sem o dono pedir. "ver o site" mergulha e a abertura (`.entrada-abertura`, fora do diálogo, `data-abertura` no `<html>`) abre a Home a partir do clarão; "jogar Pernoite" recua e mostra a logo (beta: só entra quem tem a chave do jogo; sem ela, "em breve"); com a chave, o jogo carrega por baixo da logo (diálogo ainda aberto) até a marca `cripta:live` (teto 15 s) e a abertura vermelha o revela; entre salas vale o D4. **Meta de carga (dono, 08/12): a entrada de verdade em até 4 s.** O módulo do 3D e o pacote da sala são pedidos antes da hidratação; o esboço em CSS só aparece se o 3D passar de 3,5 s ou falhar (`data-fase="sem3d"`). A portaria vem pré-montada em `public/entrada-sala/portaria.pack` (gzip, ~2 MB; `pnpm entrada:bake`, mesmo Worker, texturas em WebP até 512 px); **rode `pnpm entrada:bake` quando a planta, as peças ou a luz da camada `hotel` mudarem** (o `pnpm dev`/`build` avisa quando o pacote ficou velho); sem o pacote, o Worker monta como antes (`?sala=montar` força). O som é só a chave do navbar (o botão "som" da entrada usa a mesma). Fechar passa por `entradaStore.close(motivo)`; enquanto aberta segura a ambiência das salas e o prazo do `useIntentReady`. Comando `entrada` do console reabre. Não há relíquia da entrada: a contagem deriva do catálogo (`RELICS.length`, hoje 10). Módulos lazy da entrada não importam `react-dom` nem `copy.ts`.
- Console global em `src/interaction/console/` (`/` fora de campos, HUD, menu mobile): lógica pura em `parse.ts`/`commands.ts` (efeitos aplicados pela ilha `ConsoleSession`, carregada por `import()` na 1ª abertura via `LazyConsoleSession`), `<dialog>` em `ConsoleOverlay`; dados do servidor via `SiteChrome` (`src/components/layout/SiteChrome.tsx`), que também envolve o `src/app/not-found.tsx` (404 na raiz, `<h1>` estático `CryptEmpty`; console e som só no cliente). Relíquia ASCII do Contato em `src/rooms/terminal/` (three + AsciiEffect só por `import()`).
- Biblioteca (`/blog`, `/blog/[slug]`): lógica pura em `src/lib/content/library.ts` (destaque, anos, vizinhos sem wrap) e `src/lib/reading.ts` (progresso e relíquia Leitor, que só conta rolagem após input do visitante e dwell só com aba visível); ilhas pequenas em `src/components/blog/` (`LedgerRustle` som de folha, `ReadingBar` em portal acima do HUD, `CopyCodeButton`); o `pre` do MDX dos posts é `CodeBlock` via `MdxContent components`. Ilhas cliente não importam o `copy.ts` inteiro (custou +15,6 KB em todas as rotas): os rótulos descem do servidor por props.
- Platina e livro: API em `src/app/api/{run,ranking}` sobre `src/lib/ranking/` (lógica pura testada: `validate`, `token` HMAC, `rules`, `store`/`limiter` atrás de interfaces; `handlers.ts` testado com `Request` real; `server.ts` liga o ambiente; loja em memória só em dev ou com `RANKING_MEMORY_STORE=1`). Fase 7: com `KV_REST_API_URL/TOKEN` (ou `UPSTASH_REDIS_REST_*`) a API usa o Upstash Redis (`upstashStore.ts`: `record` atômico em Lua com lápide, `top` = 1 `ZRANGE` com o apelido no membro do ZSET; limitadores `@upstash/ratelimit` que fecham em falha, com tetos globais; prefixo de chaves por `VERCEL_ENV`); na Vercel só `production`/`preview` usam o Redis, o resto responde 503. Moderação: `GET /api/ranking/moderation` (lista com `runId`) e `DELETE /api/ranking/<runId>`, ambos com `Authorization: Bearer <ADMIN_TOKEN>`. Segredos `RANKING_SECRET`/`ADMIN_TOKEN` por ambiente (Vercel env; `.env.local` só em dev, ver `.env.example`); sem segredo a API responde 503 e o jogo segue. **Produção exige um banco Upstash só dela** (o prefixo não isola credenciais) e `.vercelignore` protege o `vercel deploy` local (o CLI não lê o `.gitignore`). Tela de platina carregada por `import()` (`PlatinumHost`; rótulos por props com `fillTemplate`, sem `copy.ts` nas ilhas cliente), livro no Contato (`PlatinumBook` + `bookStore`). As pausas do Lenis são contadas e a da navegação tem dono (`holdNavigation`/`releaseNavigationHold`). Cabeçalhos de segurança no `next.config.ts` (CSP mínima sem `script-src`).
- **Carregamento tardio (Fase 8):** GSAP, ScrollTrigger e Lenis não estão no JS inicial. `src/lib/motion.ts` expõe `getGsap()` (síncrono, `null` se ainda não chegou — animações de gesto pulam), `whenGsap(run)` (efeitos contínuos esperam e cancelam no cleanup) e `afterLoadIdle`; `SmoothScroll` cria o Lenis depois do `load` e o guarda em `lenis-bridge` (`getLenis()`). Não importe `gsap`/`lenis` estaticamente em código que roda no layout. A Ruína e a Gravura só criam matter-js/three no 1º gesto (`useIntentReady`).
- **Lenis** for smooth scroll, bridged via `src/lib/lenis-bridge.ts` (`pauseLenis()`/`resumeLenis()`) and `SmoothScroll` provider — must be paused/resumed around page transitions.
- **View Transitions API** (Next.js `experimental.viewTransition`, enabled in `next.config.ts`) drives route transitions, with a GSAP crossfade fallback (`src/animations/pageTransitionFallback.ts`) when the API is unsupported or reduced-motion is active. Full flow documented in `docs/view-transitions.md`.
  - `src/lib/navigation.ts` → `navigateWithTransition()` is the actual navigation logic (View Transition vs. fallback, direction-aware `nav-forward`/`nav-back`).
  - `src/lib/nav.ts` → just the static `NAV_LINKS` array shared by HUD/Footer. Don't confuse the two files.
  - `TransitionLink` / `LinkHover` components and `useViewTransition` hook wrap this for use in components.
- Desktop-only spatial effects must degrade to a normal document-flow layout on mobile — never animation-gate content visibility (avoid FOIC: content must be legible without JS/scroll).

### Route structure

```
src/app/
  layout.tsx              # root: fonts, Loader, SmoothScroll provider
  (site)/
    template.tsx           # View Transitions wrapper
    layout.tsx
    page.tsx                # home
    about/, work/, work/[slug]/, blog/, blog/[slug]/, contact/
  sitemap.ts, robots.ts
```

Server Components by default (MDX/JSON reads, SEO, static markup); Client Components only where GSAP/Lenis/hover/interactivity require it.

### SEO

`buildPageMetadata()` in `src/lib/seo/metadata.ts` is the single place building per-route `Metadata` (Open Graph + Twitter card), given title/description/path — call this from every route's `generateMetadata`/`metadata` rather than constructing Metadata objects ad hoc. `src/lib/seo/url.ts` provides `getSiteUrl()`/`absoluteUrl()`.

### Contact

No backend/form submission (the only API is the platina book, `src/app/api/{run,ranking}`). `/contact` is the Terminal room: ASCII altar (`src/rooms/terminal/`), an embedded console (`LazyConsoleSession`), the visible email from `content/site.json` with a `CopyButton` and a `mailto:` link (`buildMailtoUrl`), plus the relic inventory. The footer keeps `CopyEmailButton`. See `docs/contact.md` (may be stale).

### O jogo da Cripta (`src/game/`: motor da Fase 1A + Episódio 1 no hotel, em alta fidelidade)

Jogo em primeira pessoa (three, luz assada + cadeia de quadro) que mora SOBRE o site e fica desligado por padrão. Contratos, emendas e privacidade: `docs/superpowers/specs/2026-10-22-jogo-motor-contratos.md` (§7 lista as emendas); plano e ledger: `docs/superpowers/plans/2026-10-22-jogo-fase-1a-motor.md` e `.superpowers/sdd/jogo-fase-1a/progress.md`. Bíblia/índice: `docs/superpowers/JOGO-INDEX.md`.

- **Ativação:** chave `lainciano:jogo:v1` = `"on"` (`src/game/activation.ts`; `?jogo=1` liga e limpa a URL; `jogo`/`jogo on`/`jogo off` no console `/`; só `jogo off` apaga). `wipeGame` ("desconectar", 1B) NÃO apaga a chave. Modo leitura não abre o jogo. Com o jogo aberto o `/` não abre o console do site (sai-se pelo botão "Sair do jogo").
- **JS inicial = 0 B:** só `GameHost.tsx` + `activation.ts` + `labels.ts` entram no pacote inicial; a casca (`shell/GameShell.tsx`) é `lazy`, a sessão/`three`/`zod` chegam por `import()`. `three` só em `src/game/runtime|render|layers|player|interaction` (nunca no host); módulos lazy não importam `react-dom`, `copy.ts` nem o `GameHost`; rótulos descem por props (SiteChrome → GameHost → GameShell). Conferir sempre com `pnpm build && scripts/measure.sh` (teto: +1 KB brotli por rota sobre `261afc6`; pela medição da B6 sobram ~38 B; qualquer rótulo novo no shell se mede).
- **Camadas do código:** `runtime/` (engine em alta fidelidade: kit `render/hdKit.ts`, superfície com luz assada `render/surface.ts`, cadeia de quadro `render/look.ts` com níveis alto/médio/baixo e escala adaptativa; `session.ts` liga tudo, `panels.ts` pilha de painéis, `phone.ts` = o menu de pausa (o antigo celular, nome interno até o T5 trocar pelo computador), `hints.ts`, `debug.ts`), `layers/` (contrato `Layer.load(ctx, signal, own)`: nunca toca `ctx.scene`, tudo passa por `own`; `layers/hotel/` é o episódio, `layers/cinza/` a sala de engenharia dos e2e, `?debug=1&camada=cinza`), `player/` (controlador, mãos, lanterna com limite de perto `flashNear.ts`; o código do celular nas mãos está dormente até as mãos novas), `input/` (ações semânticas, teclado/mouse/toque), `interaction/` (alvo, aviso de perto, segurar, exame), `world/` (colisão, lugares, alcance, superfícies), `save/` (zod, `patch` validado, `wipeGame`), `puzzles/`, `audio/`, `shell/` (DOM: prompt, legendas, leitor, celular, exame).
- **Regras que não quebram:** Esc nunca é o "voltar" (painéis fecham com E, ⌫ ou botão direito; perder o travamento mostra "pausado"); aviso de interação só de perto (1,45 m no chão, 2,4 m em 3D); toda cor/espaço/duração/z-index por token do `globals.css`; `.focus-ring`; reduced-motion e modo leitura respeitados; sem asset externo (modelos e texturas são código).
- **Inércia da mão (T14):** `player/inertia.ts` (mola amortecida por eixo, ω 15 · ζ 0,6, subpassos ≤ 1/120 s, teto suave 7°/5°) alimentada por `yawRate`/`pitchRate` que o controlador deriva do giro da câmera por quadro (salto > 1,5 rad ou teleporte = 0); `handsAnim` soma ao balanço (a mistura some com painel/celular/guardada; zero com movimento reduzido, `settings.bob` desligado e `still`); o feixe segue porque o SpotLight é filho da lanterna. Debug: `__cripta.handsState.inertia`.
- **Áudio (`audio/`):** `createGameAudio()` procedural em WebAudio como placeholder dos sons do dono; sai pelo `soundEngine.ambienceBus()` do site, então só toca com o som LIGADO, fora do modo leitura e depois do 1º gesto. Pontos de troca por stems/gravações: `overrides` (chaves `soundKey`) e `buildHum` em `game-audio.ts`; receitas em `recipes.ts`; passos em `footsteps.ts`. Volume = `settings.volume`, ao vivo. **Exceção de áudio CC0 de terceiros (02/12/2026):** só passos de granilite/tapete/madeira/metal (`public/game/audio/steps/`, `audio/samples.ts` ligado ao `overrides`, fallback procedural; créditos em `CREDITS-AUDIO.md`), autorizada pelo dono; qualquer outro áudio externo exige nova autorização (a regra "sem asset externo" vale para o resto).
- **Debug e medição:** `window.__cripta` só em dev ou `?debug=1` (camada, lugar, câmera, `fps.p50/p95`, `renderer`, `save`, `errors`, `interact`…); marcas `performance.mark("cripta:shell|engine|layer|first-frame|live|warm")`; `?hintgap=N` acelera a escada de pistas; `?falha=camada|jogador` provam o caminho de falha. Erro em 30 quadros seguidos para o loop e mostra o aviso "voltar ao site".
- **Testes:** `pnpm test` (unit, rápido); `pnpm e2e` (`playwright.config.ts` sobe `pnpm build && pnpm start -p 3200`: garanta a 3200 livre com `ss -ltnp | grep 3200` para não testar build velho; um worker, SwiftShader ~110–290 ms/quadro). Specs do jogo em `e2e/game-*.spec.ts`; os de ciclo de vida usam `lightGame` (`e2e/helpers/light.ts`: qualidade 240, janela 800×500). Estratégia: unit + só o spec tocado enquanto implementa; `pnpm e2e` completo 1× no fim da tarefa que mexe em DOM/WebGL e 1× no fim da fase; specs `@slow` (pixel, sombra, vazamento, `game-perf.spec.ts`) só quando render/modelos/texturas mudam. Aparência e "sensação" ficam para o roteiro do dono; colisão, save, pilha de painéis, vazamento e travamento do mouse têm teste automatizado.
- **Medição de base:** `e2e/game-perf.spec.ts` (20 ciclos abrir/fechar, fps de regressão, `test-results/game-bytes.json`, `game-perf.json`, `game-timing.json`). Nos aparelhos do dono (PC, notebook, celular): abrir `/?jogo=1&debug=1`, no console do navegador `__cripta.fps` parado e andando (W) e anotar `p50/p95` no ledger.

#### Episódio 1 no hotel (T5): o que existe

- **Camada `hotel`** (`src/game/layers/hotel/`): planta da portaria (a da 1B) + copa + varanda + o ônibus do prólogo (ilha no grafo em x = 40); `episode.ts` (o episódio como redutor puro: relógio 0444 → chave do relógio → portinhola → chave 12 → relógio anda → chuva; confiança do cachorro em degraus com a emenda 1; mestra; porta norte; café; cigarro sem volta; nome/rosto; fita), `play.ts` (objetos, despacho, estado visual), `dog.ts`/`dogRig.ts` (o Vigia: cérebro puro + corpo do T1 no degrau B, anda pelo grafo só longe da câmera), `prologue.ts` (04:43 → apagão → ônibus → varanda; flag `ep1:inicio`; `?prologo=0|onibus` no debug), `story.ts`, `texts.ts` (RASCUNHO; manual `docs/superpowers/manual-trocas.md`). Luz assada em `public/game/hotel/sala.light.bin` (`pnpm game:bake hotel [rascunho|final]`; malha estática nova sem assado = erro no `next dev`).
- **Save v2** (`save/schema.ts`, migração de v1): qualidade `auto|alto|medio|baixo`. Debug do episódio: `__cripta.game` (estado) e `__cripta.gameAct(ação)`.
- **Casca:** a porta do site (`shell/SiteDoor.tsx`, uma vez por aba, fora com `?debug=1`), o livro de hóspedes no leitor (`shell/GuestbookForm.tsx`), o menu de pausa no centro (`Phone.tsx`, diálogo "pausa"; o teclado do balcão também o abre). e2e: `e2e/game-hotel.spec.ts`, `e2e/game-episodio-1.spec.ts` (ponta a ponta).

#### Episódio 2 "Hóspedes" na ala (E0–E7): o que existe

- **Noites:** `save/nights.ts` (`nightOf`, `nextNight`: zera a noite, guarda `puzzles.hospede`; flags `chegada:*`); o cartão do fim do 1 tem "a noite seguinte" (`Doc.actions` → `ctx.newNight`, reset + patch + relaunch). No hotel, `nightStart(n)` no redutor (noite ≥ 2: chave do relógio no gancho, Vigia confiando, a porta norte não fecha o episódio); a chegada por legendas (`CHEGADA`, flag `chegada:vista`, Enter segurado pula); rondas com a página da ala e o livro com as linhas "noite 1/3" na letra dela.
- **Camada `ala`** (`src/game/layers/ala/`): `plan.ts` (cômodos `ALA_ROOMS`, paredes com vãos, móveis e poltronas que colidem, lugares e grafo; `alaBlockers(save)` fecha o 12 pela corrente e pela janela na lista viva de colisão), `scene.ts` (cascas do kit por cômodo, um lote por cômodo; portas com bandeira, janelas, sacada, arandelas), `pieces.ts` (os cantos), `light.ts` (`ALA_LIGHT`: A arandela, B luar; secundários leitura, abajur do 12, portaria, cabeceiras; `pnpm game:bake ala [rascunho|final]`), `deduce.ts` (fatos `ep2:*`, `deducao:hospedes`), `trip.ts` (a viagem à noite 3: `canTravel`/`enterTrip`/`leaveTrip`, mão vazia guardada em `puzzles.viagem`, 3 min), `texts.ts` (RASCUNHO). Debug: `?jogo=1&debug=1&camada=ala`.
- **Troca de camada:** `ctx.switchLayer(camada, lugar)` escurece, grava camada+lugar e a casca reabre a sessão do save (`ui.relaunch`); a rota segue o save (`layerForPath(..., save.layer)`). Porta norte aberta → saguão; porta do saguão → portaria. O mouse pede um clique depois da troca.
- **Tom de lembrança:** `look.setMood("lembranca")` (`render/tone.ts` `gradeFor`) pelo modo 2 do pós (`ctx.post.mode(2)`); o runner volta ao padrão ao trocar de camada.
- **O fim:** bilhete do 12 → relógio de cabeceira (lugar `cabeceira-12`) → 04:44, apagão (luz e som, 2 s), cartão "noite 2 · 04:44" com "continuar" → "[em breve]"; a ala fica escura (flag `ep2:fim`).
- e2e: `e2e/game-ala.spec.ts` (camada, troca, noite 2, dedução, viagem e o 12), `e2e/game-episodio-2.spec.ts` (ponta a ponta). Ledger: `.superpowers/sdd/2026-12-06-episodio-2/progress.md`.

#### Fase 1B (Camada 01 Antessala): o que sobrou (a camada saiu no T4; o hotel reaproveita a casca, a planta e os modelos)

- **Peças da 1B que o hotel usa:** `src/game/layers/antessala/` (`scene`, `shell`, `places`, `annex`, `textures`, `models/`, `pieces/vigia/`, `contracts`/`blockout` do laboratório): planta 4,5×5,0 m, lugares `entrada, centro, balcao, atras-balcao, fundo, relogio, quadro, janela, sofa, cabideiro, vitrine, porta-norte, porta-porao` (+ copa e varanda do anexo). O `index`/puzzles da 1B saíram no T4.
- **Kit de render:** `render/kit/` (RoomSpec, `createMaker`, partes `knob`/`boxFaces`, `lamp.ts`, `floorOrigin`), `render/batch.ts` (`createStaticBatch` junta o estático em poucas calls; peças soltas = `userData.dynamic`; `bakeAtRest` assa a luz de objeto solto na pose de repouso), `render/bake.ts` (`bakeVertexLight`, AO analítico, luz de área). `__cripta.renderer.frame` mede calls/triângulos do quadro inteiro (meta da sala: ≤150 calls, ≤25 000 tris na cena do plano de entrada).
- **Laboratório de modelos:** `/?jogo=1&debug=1&lab=1[&model=id]` (`src/game/lab/`; registro como dados puros `LAB_MODELS` com `budget` por modelo; `window.__criptaLab`); todo modelo novo se registra com budget e é fotografado ali.
- **Memória do site:** `src/game/memory/` (chave `lainciano:jogo:memoria:v1`, só no navegador, sem rede, modo leitura não grava, JSON < 4 KB); `wipeGame` apaga por prefixo `lainciano:jogo:` preservando a chave de ativação. Pendente: ligar "desconectar" a `save.wipeGame()` + `memory.wipe()`.
- **Regras novas:** no jogo, `import * as z from "zod/mini"` (nunca `"zod"`); contexto WebGL perdido = status `lost` + botão continuar (`runtime/recovery.ts`, teto de 3 recriações/min); gestos de toque e segurar do celular em `input/touchGestures.ts`/`player/phoneHold.ts`; falas e legendas com ortografia correta (maiúscula no início da frase), rótulos de UI em minúsculas.
- **Processo (SDD):** e2e em paralelo só com `flock /tmp/cripta-e2e.lock`; porta 3200 livre (`ss -ltnp | grep 3200`); build com erro `next/font/google ... exactly one entry` = `rm -rf .next`; baselines de imagem da Antessala só mudam com mudança intencional (`CRIPTA_ACEITE_ANTESSALA=1 ... --update-snapshots`).

#### Biblioteca de modelos reutilizáveis (a 1B começa por aqui; sala nova monta com peças)

- `render/materials.ts` `createMaterialKit` → `engine.kit` (`phong`, `basic`, `texture(chave, draw, 64|128|256)`; tudo compartilhado, cores lineares como o protótipo 7, `protoColor`); `render/psx.ts` (snap/afim), `render/post.ts` (pós), `render/paint.ts` (`mulberry`, `blotches`, `grain`, `jagged`, `edgeWear`: sujeira e desgaste em canvas).
- `render/shapes.ts`: `chamferBox(w,h,d,{chamfer,seg,uv})` (caixa chanfrada subdividida, UV por mundo ou por face), `latticeSurface` (superfície numa grade de vértices compartilhada: piso/paredes sem fresta), `breakpoints`; `render/slab.ts`: `roundedSlab`, `ringSector`, `mergeGeometries`, `triangleCount`; `render/paper.ts`: papel pintado em código (`paintPaper`, `planPaper`).
- `layers/cinza/models.ts` (`createMaker(T, kit, own)` dá `tex`, `mesh`, `box`, `flat`): `buildTable`, `buildNote`, `buildNotebook`, `buildPencil`, `buildWardrobe`, `buildDoor` (dobradiça `porta-dobradica`, fresta, "além"), `buildRug` (tapete com franja), `buildLamp` (pendente com pivô), `buildWallDetails`; helpers privados a promover para o kit na 1B: `knob` (puxador torneado), `faces` (7 materiais da caixa chanfrada).
- `layers/cinza/textures.ts` (todas `Draw`): `drawGranilite(variante)` + `drawFloorWear`, `drawSkirting`, `drawThreshold`, `drawWall(semente, largura, feições)` + `WALL_BAND`, `drawCeiling`, `drawWood`/`drawWornEdge`/`drawVeneer`/`drawWardrobeDoor`/`drawEscutcheon`, `drawDoorPaint`/`drawFramePaint`, `drawRug`/`drawRugSide`/`drawFringe`, papel/caderno/lápis/esmalte. `layers/cinza/scene.ts`: `LATTICE` (grade comum, passo 20 cm), receitas de luz e sombra (`CINZA_LIGHTS`, `LAMP_SHADOW`: near 0,5 · bias −0,0005 · normalBias recalculado por receptor), `buildCinzaScene`; o piso, as paredes e o rodapé ainda são funções privadas dessa cena: a 1B os extrai para `render/kit` com parâmetros (largura, altura, vão da porta).
- Regras de modelo: espessura real, chanfros, nada coplanar, faces grandes subdivididas, decalque de piso reusa os vértices do piso, desgaste onde o uso pede, silhueta legível, sem caixa genérica.

## Explicitly out of scope for this project

- No database or ORM (Prisma, Supabase, Neon, etc.). Exceção aprovada: Upstash Redis apenas para o ranking da platina (spec Cripta 8.5); provisionado na Fase 7 (Preview/Development no projeto Vercel `lainciano` (domínio `lainciano.vercel.app`), integração `lainciano-ranking`).
- No headless CMS (Sanity, Contentful)
- No Framer Motion as the primary animation library (GSAP is)
- No `@studio-freight/react-lenis` (deprecated — use `lenis` directly)

## Docs

`docs/` has deeper references worth reading before large changes: `design-system.md` (tokens/components/a11y checklist), `content-system.md` (voice/tone/copy rules), `data-layer.md` (content shape), `tech-stack.md`, `view-transitions.md`, `seo.md`, `contact.md`, `sprints.md` (phased project plan/status).
