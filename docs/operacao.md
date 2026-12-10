# Operação: publicar, migrar e verificar

**Estado:** levantado a 2026-09-27 e atualizado a 2026-12-10 após a publicação da atualização visual da página Início. A migração `20261207110328` aparece no histórico Supabase como versão `20261207150131`; o ficheiro versionado no repositório mantém o nome `20261207110328_ferias_aprovadas_gerente_nao_bloqueiam_equipa.sql`. **Regra do Gerente, 2026-09-26: nunca fazer `git push` para `main` sem autorização explícita, mesmo quando pediu para implementar algo.** `DEPLOY.md` e `ROLLOUT_PLAN.md`, na raiz, são apenas redirecionamentos para esta documentação.
**Ler quando:** publicar uma alteração de código, de função do servidor ou de base de dados; escrever ou alterar um fluxo do GitHub; verificar algo contra a produção; decidir se um push é seguro.

## 1. As três coisas que "publicar" pode querer dizer

Não há um único botão de publicar: o ecrã, as funções do servidor e a base de dados seguem **três caminhos independentes**.

| O quê | Como se publica | Gatilho |
| --- | --- | --- |
| **Ecrã** (React/Vite) | A Netlify constrói e publica | `git push` para `main` |
| **Funções do servidor** (Edge Functions) | Um fluxo do GitHub publica as três de uma vez | `git push` que altere `supabase/functions/**` ou `supabase/config.toml` |
| **Base de dados** (migrações SQL) | À mão, com uma ligação direta | Nenhum — nem o Git push nem a Netlify aplicam isto automaticamente |

## 2. Publicar o ecrã (Netlify)

- **Repositório:** `git@github.com:AlemeSilva/ssas_turno-h3.git` (público). **Site Netlify:** `turno-h3` (id `1864742a-de9f-4eff-b6c4-eaa19a2b7bff`), produção em `https://turno-h3.netlify.app`. O CLI `netlify` está autenticado nesta máquina.
- **Um `git push` para `main` publica logo em produção** (`netlify.toml`, `[context.production]`), salvo `[skip ci]`/`[skip netlify]` na mensagem do commit (OP-01); não há ambiente de staging. Um push para outro ramo cria uma **pré-visualização** em `https://[nome-do-ramo]--turno-h3.netlify.app`.
- **Última publicação verificada:** 2026-12-10, commit `c198615e656fbbc0b06632c7604d926bd6a4cdaa` (`feat(ui): amplia o painel operacional por perfil`), deploy `6b1afa20404d1538a768d1ef`, estado `ready` em produção. A Netlify confirmou `commit_ref` e contexto `production`; `https://turno-h3.netlify.app` respondeu HTTP 200. Inclui menu lateral compacto com ícones e tooltips acessíveis, painel operacional também para Operador/Operador H3, férias aprovadas pessoais, contagens limitadas de ausências e plantão informativo para esses perfis. Não exigiu migração da base nem publicação de Edge Functions.
- Constrói com `npm run build` (`tsc -b && vite build`) em Node 22, publica a pasta `dist`. As variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` vêm da UI da Netlify, nunca do repositório; localmente ficam em `.env.local` (fora do controlo de versão).
- **OP-01** O plano da Netlify tem um limite mensal de créditos de deploy (plano "Personal", ~15 créditos por deploy de produção); cada push desnecessário para `main` consome-o. Uma alteração que não precisa de novo deploy (por exemplo, só documentação) pode levar `[skip ci]` ou `[skip netlify]` em qualquer parte da mensagem do commit — a Netlify não constrói esse commit (confirmado na documentação oficial da Netlify).
- **OP-02** Nunca publicar sem autorização explícita do Gerente, mesmo quando o pedido original era "implementa isto": implementar e fazer commit **local**; só depois perguntar "posso fazer push?". Juntar vários pedidos pendentes num só push, para poupar créditos.
- **Provar que um deploy correspondeu ao commit certo:** `netlify api listSiteDeploys --data '{"site_id":"1864742a-de9f-4eff-b6c4-eaa19a2b7bff","per_page":3}'` mostra o estado, o `commit_ref` e a hora. Prova mais forte: os builds são reprodutíveis — `git archive HEAD` para uma pasta limpa, ligar `node_modules` e `.env.local`, `npm run build`, e o `dist/assets/index-<hash>.js` resultante é **exatamente** o que a produção serve (`curl -s https://turno-h3.netlify.app/ | grep -o 'assets/index-[^"]*\.js'`, depois `cmp`).
- **Rollback:** na UI da Netlify, em Deploys, "Publish deploy" sobre uma versão anterior é imediato; corrigir a fonte exige depois um `git revert` em `main` (senão o próximo push republica a versão com o problema).

## 3. Publicar as funções do servidor (Edge Functions)

- Fluxo `.github/workflows/deploy-functions.yml`: dispara em `push` para `main` que altere `supabase/functions/**` ou `supabase/config.toml`, ou manualmente (`workflow_dispatch`). Publica **sempre as três funções** (`sugerir-escala`, `desactivar-saidos`, `gerir-utilizadores`) com a CLI da Supabase, usando o segredo `SUPABASE_ACCESS_TOKEN` do repositório.
- **OP-03** Alterar uma função é alterar comportamento em produção assim que o push chega a `main` — a mesma regra de pedir autorização antes de publicar (OP-02) aplica-se aqui também. Ver `docs/edge-functions.md`.

## 4. Aplicar uma migração na base de dados

- **Não há `supabase db push` nem CI a aplicar migrações.** As migrações (`docs/base-de-dados.md`, secção 11) são aplicadas manualmente por SQL ou pela ferramenta Supabase. A migração `20261207110328` foi aplicada a 2026-12-07; a função ativa permite férias dos colegas sobre férias aprovadas do Gerente, com os restantes conflitos preservados.
- A aplicação foi feita pelo Supabase MCP e ficou registada como versão `20261207150131`, associada ao nome do ficheiro `20261207110328_ferias_aprovadas_gerente_nao_bloqueiam_equipa`. O repositório e o histórico Supabase não têm correspondência integral de nomes para as migrações antigas; ver a nota na secção 11 de `docs/base-de-dados.md`.
- **Push e migração são atos diferentes:** um commit/push com `[skip netlify]` guarda a migração no Git e evita construir/publicar o frontend, mas não muda a base. A função só muda quando a instrução SQL é aplicada manualmente à base Supabase. Aplicar SQL sem push também seria tecnicamente possível, mas deixaria a produção sem a migração registada no repositório; o processo normal é versionar primeiro e aplicar depois, cada passo com a autorização exigida.
- **Ligação:** `.db_conn`, na raiz do repositório (gitignored, nunca commitado) — a connection string direta (forma "pooler") do projeto Supabase `usqzsprhqxpupizhpenz`. Verificar este ficheiro **antes** de pedir credenciais ao Gerente; já existe.
- **Sem `psql`, Docker ou instalação local da CLI Supabase** neste ambiente. `npx supabase migration new` pode ser executado pontualmente para gerar o nome/ficheiro de migração; isso só cria um ficheiro local e não aplica SQL. As ligações diretas fazem-se com um pequeno script Node (`pg`, instalado à parte na pasta de rascunho) que lê `.db_conn` e liga com `ssl: { rejectUnauthorized: false }`.
- **OP-04** Uma migração real que fica aplica-se autónoma (uma instrução de cada vez, sem embrulhar em transação — a maioria já traz o seu próprio `begin`/`commit` quando precisa). Uma consulta ou teste **exploratório** embrulha-se sempre em `begin; … rollback;`, mesmo que altere ou substitua uma função (`create or replace function` é transacional: a versão em produção só muda de facto num `commit`).
- **OP-05** Depois de qualquer execução que tocou tabelas reais, provar por **consulta** que não sobrou resíduo (contar as linhas com os marcadores sintéticos usados), nunca só confiar no `rollback`.
- **OP-10** Para uma alteração apenas de regra na base: rever e versionar a migração; pedir autorização explícita para o push; enviar para `main` com `[skip netlify]`; pedir autorização separada antes de aplicar a migração; depois confirmar a função ativa e validar o caso pretendido numa transação revertida. O push não substitui nem autoriza a aplicação da migração.

## 5. Testar as regras da base de dados (pgTAP) contra produção

- **Não existe CI para a suite** `supabase/tests/*.sql` (33 ficheiros — `00_helpers.sql` + 32 testes, `01` a `32`; `pgtap.yml` foi removido a 2026-09-25 porque reaplicava migrações antigas sobre produção). Não executar a suite completa contra produção sem revisão do ficheiro: alguns testes removem registos de férias do ano corrente e desativam temporariamente o Gerente, mesmo dentro da transação. Preferir uma base isolada; para produção, usar um smoke-test limitado ao caso, sempre revertido e seguido de consulta de resíduo zero.
- **Forma:** uma só ligação; `begin`; opcionalmente as migrações ainda por aplicar, na mesma transação, para comparar "antes" e "depois"; cada ficheiro de teste dentro de `savepoint`/`rollback to savepoint`; a execução **termina sempre em `rollback`** — nada fica gravado.
- **OP-06** Desde 2026-09-25 a produção **não tem** a extensão `pgtap` nem o schema `tests` instalados (removidos a pedido do Gerente). Cada execução tem de os criar **dentro da própria transação** (`create extension pgtap with schema extensions`, depois `supabase/tests/00_helpers.sql`) — desaparecem com o `rollback` final.
- **A concatenação migração+teste tem uma armadilha:** uma migração nova **não** traz o seu próprio `begin`/`rollback` (autocommita quando aplicada a sério); um ficheiro de teste tem o seu **próprio** `begin`/`rollback`, só à volta do seu corpo. Colar os dois ficheiros com um simples `cat` faz a migração correr **antes** do `begin` do teste — aplica-se a sério, mesmo se o teste depois reverter. Solução: montar um script com **um único** `begin`/`rollback` exterior, tirando as linhas `begin;`/`rollback;` de cada ficheiro individual.
- **OP-07** Nunca simular condições em produção reescrevendo funções ou vistas dentro da transação (mesmo revertida) para fingir outra data ou estado — só correr os testes reais, sem alterações extra. Ficou definido a 2026-09-25 depois de uma simulação de "relógio" ter sido interrompida por ir além do pedido.
- **OP-08** Nunca acionar ao vivo, para "só verificar", uma ação genuinamente irreversível (por exemplo Fechar Mês do Headcount) — verificar o estado do botão (ativo/desativado) e confiar nos testes já passados para o caminho de escrita.

## 6. Verificar o ecrã sem credenciais

Não há conta de teste à mão. Para ver e testar o ecrã autenticado sem tocar em produção: um **Supabase falso**, feito só na pasta de rascunho (nunca no repositório) — um plugin do Vite que troca `src/lib/supabase.ts` por uma implementação em memória (tabelas fixas, `rpc`, `channel`, `functions.invoke`, sessão simulada), com cenários trocáveis por parâmetro de URL. **Cuidado:** `preview_start` lê `.claude/launch.json` da pasta onde a sessão foi lançada (não da pasta do projeto); um nome de configuração desconhecido cai silenciosamente na configuração real (com Supabase verdadeiro) — confirmar sempre a porta/nome devolvidos antes de continuar.

## 7. Fluxos do GitHub Actions — resumo

| Fluxo | Dispara em | O que faz | Estado |
| --- | --- | --- | --- |
| `deploy-functions.yml` | push a `main` que toque `supabase/functions/**` ou `supabase/config.toml`; manual | Publica as 3 Edge Functions | ativo |
| `security-audit.yml` | push a `main` que toque `package.json`/`package-lock.json`; manual | `npm audit --production` | ativo; **0 vulnerabilidades** (verificado a 2026-09-27) |
| `e2e.yml` | **só manual** (`workflow_dispatch`) | Semeia dados sintéticos, corre a suite Playwright contra o build local, limpa no fim | **desligado do push de propósito** — usa `SUPABASE_URL`/`SERVICE_ROLE_KEY` **de produção**; correr só quando for mesmo preciso |
| ~~`pgtap.yml`~~ | — | — | **removido a 2026-09-25** (reaplicava migrações antigas em produção a cada execução) |

## 8. No fim de uma tarefa de implementação

- **OP-09** Confirmar **ao vivo**, nunca de memória, e fechar com dois veredictos, no vocabulário fixo do Gerente:
  - **Base de Dados:** Tudo implementado | Depende de autorização | Falta implementar
  - **Netlify:** Falta deploy | Tudo implementado | Falta implementar
- Uma pergunta de sim/não do Gerente recebe **"Sim"** ou **"Não"** como primeira palavra, depois o detalhe.

## 9. Limites e lacunas conhecidos

- Não há ambiente de staging. Verificar a interface com o Supabase falso (secção 6); fazer em produção apenas smoke-tests de base estritamente delimitados e revertidos. A suite pgTAP completa requer uma base isolada (secção 5).
- `e2e.yml`, ao correr, semeia e apaga dados **na produção real**; por isso está desligado do push automático.
- Existe `supabase_migrations.schema_migrations`, mas o histórico não corresponde integralmente aos ficheiros antigos deste repositório e inclui registos de outros trabalhos no mesmo projeto Supabase. Confirmar sempre a função e o esquema ativos; não tratar a contagem dessa tabela como inventário completo das migrações Turno H3.

## 10. Código e referências

- `netlify.toml`, `.github/workflows/` (`deploy-functions.yml`, `security-audit.yml`, `e2e.yml`), `supabase/migrations/`, `supabase/tests/README.md`, `supabase/config.toml`.
- `docs/edge-functions.md` (as três funções e os seus agendamentos), `docs/base-de-dados.md` (o que cada migração numerada mudou), `docs/testes.md` (as quatro camadas de teste).
