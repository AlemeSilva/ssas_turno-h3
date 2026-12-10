# Início

**Estado:** levantado do código a 2026-12-10. A página é a primeira que qualquer utilizador vê ao entrar (`/inicio`; a raiz do site redireciona para aqui).
**Ler quando:** explicar ou mudar o que o utilizador vê ao entrar (saldo de férias, turno atual, próxima semana) ou o cockpit do Gerente (ausências, plantão de feriados, férias da equipa). Substitutos e plantão têm o procedimento completo em `docs/ferias-e-plantoes.md`.

## 1. Interface

A página usa um masthead ameixa com a identificação da área e apontamentos discretos âmbar/roxo. Os cartões de indicadores e a informação operacional mantêm superfícies claras e neutras para leitura rápida; a identidade da parceria não altera os valores nem as regras funcionais abaixo.

Título **"Bem-vindo, NOME"**, masthead ameixa e data operacional. Todos os perfis veem a mesma estrutura de atalhos e painéis; o conteúdo varia conforme o papel, preservando a informação pessoal e as permissões existentes.

### 1.1 Vista pessoal (Operador e Operador H3)

- Três atalhos de operação: **Escala do mês**, **Plano de fim de semana** e **Checklist ativo**. **Relatórios semanais** só aparece para Gerente e delegado, de acordo com o acesso já existente.
- **Próxima semana** tem o mesmo formato da vista de gestão: turno do próprio utilizador e, separado pelo divisor em degradê, H3 em bold com o nome de quem efetivamente executa o turno, horário e intervalo sexta a quinta. Se não há atribuição efetiva, mostra **Por atribuir**.
- **Turno atual** continua visível com turno e horário, ou "Férias" durante férias aprovadas; segue as regras INI-02 e INI-03.
- **As tuas férias** mantém o total anual aprovado e pendente, a barra de saldo e o limite de 22 dias, apenas para a própria conta.
- **Ausências da equipa** mostra contagens de pessoas ativas ausentes hoje e na próxima semana, sem nomes nem períodos individuais.
- **Férias aprovadas · tuas** lista as datas e dias úteis de cada período aprovado da própria conta no ano corrente.
- **Plantão de feriados** fica visível a todos. Para Operador e Operador H3 é apenas informativo; as ações de confirmação mantêm-se restritas a Gerente/delegado ou ao Gerente titular, conforme `docs/ferias-e-plantoes.md`.

### 1.2 Vista do Gerente e do delegado

- Quatro atalhos levam a **Escala do mês**, **Plano de fim de semana**, **Checklist ativo** e **Relatórios semanais**. Os três atalhos de operação aparecem a todos; Relatórios segue a permissão já existente de Gerente/delegado.
- **Próxima semana** mantém o turno do próprio utilizador e, separado por um divisor em degradê discreto roxo/âmbar, mostra o turno H3 em bold, o nome de quem efetivamente o executará e o horário. O intervalo é sexta a quinta. Se o H3 escalado tiver férias aprovadas, mostra o substituto confirmado; sem atribuição, mostra **Por atribuir**.
- **Férias por aprovar** mostra uma lista de cada pessoa **ativa** (o Gerente não entra), com dias úteis por ordem decrescente e depois alfabética. Dias pendentes diferentes de zero são destacados a âmbar.
- **Ausências da equipa** separa períodos aprovados que cobrem **Hoje** dos que intersectam a **Próxima semana**, exibindo pessoas ativas e permitindo abrir o detalhe apenas na vista de Gerente/delegado. Na vista pessoal mostra só contagens, sem nomes ou intervalos.
- **Férias aprovadas** mostra a distribuição anual de dias úteis por pessoa ativa.
- **Plantão de feriados** ocupa a largura disponível para todos e lista os próximos feriados úteis. A vista pessoal não expõe ações; o fluxo de confirmação da gestão está em `docs/ferias-e-plantoes.md`.
- Clicar num nome abre um diálogo com **título** só o **NOME** e, por baixo, a **descrição** "Férias aprovadas em AAAA" (ou "Férias por aprovar em AAAA"), em duas linhas distintas, sem travessão; dentro, cada período ("DD/MM/AAAA a DD/MM/AAAA" e "Nd") e o **Total**, que passa a vermelho acima de 22 dias.

## 2. Regras

- **INI-01** O saldo mostrado na vista pessoal conta **só** pedidos do tipo férias (`FERIAS`, não `LICENCA`), **aprovados e pendentes**, cuja **data de início é do ano corrente**, em **dias úteis** (segunda a sexta, sem descontar feriados). Para Operador e Operador H3, é a mesma conta do limite da base (COL-04). Um pedido antecipado em dezembro para janeiro do ano seguinte não reduz o saldo mostrado para o ano corrente; entra no resumo quando esse ano começar. O titular Gerente não tem este cartão pessoal nem está sujeito ao limite anual.
- **INI-02** O **turno atual** é o da linha de escala que cobre a **data civil de hoje** (o intervalo de sábado a sexta). **Não aplica a regra das 22h de sexta** (SEM-14): na sexta à noite, depois das 22h00, ainda mostra a semana anterior.
- **INI-03** Ao **sábado e domingo**, quem não é H3 vê "Fim de semana" em vez do turno (ao fim de semana só o H3 trabalha). Nos feriados o cartão não muda (o plantão vê-se na Escala do Mês).
- **INI-04** A **próxima semana** usa a "sexta administrativa" (hoje, se for sexta, senão a sexta seguinte): o cartão descreve de sexta a quinta e mostra o turno da linha do **sábado imediatamente a seguir** a essa sexta (`docs/calendario-h3.md`, SEM-05 e SEM-13). Como a janela do rótulo (sexta a quinta) e a da escala (sábado a sexta) não coincidem, no dia da sexta o cartão anuncia já a semana que começa nessa noite.
- **INI-05** As listas do Gerente mostram **só equipa ativa** e excluem o próprio **Gerente**: "as férias do próprio Gerente são geridas fora desta app". Quem já saiu da equipa deixa de aparecer, mesmo com férias aprovadas.
- **INI-06** As ausências de "Hoje" são as **aprovadas** que cobrem hoje; as de "Próxima semana" tocam o intervalo de sexta a quinta seguinte e não repetem as de "Hoje".
- **INI-07** O plantão de feriados lista só feriados **do ano corrente, de hoje em diante e em dia útil**.
- **INI-08** O bloco H3 do cartão **Próxima semana** usa a linha de escala do sábado que se segue à sexta administrativa (a mesma regra do turno do próprio utilizador). Quando essa pessoa tem uma ausência aprovada que intersecta o intervalo sexta–quinta, mostra o substituto confirmado para a segunda-feira civil que mais se sobrepõe à janela; se não houver substituto, mostra **Por atribuir**. Não mostra o operador original enquanto está ausente.
- **INI-09** Na vista de Operador e Operador H3, as contagens de **Ausências da equipa** são de pessoas ativas distintas com ausência aprovada hoje ou no intervalo da próxima semana. A interface não apresenta nomes nem períodos individuais; as políticas de acesso à base mantêm-se inalteradas.

Os resumos atualizam-se em tempo real (subscrição de férias, semanas de substituto, plantões e escala). A vista pessoal não consulta a distribuição anual individual da equipa.

## 3. Limites conhecidos

- O turno "atual" e a "próxima semana" só consideram a linha de escala **da própria pessoa**: um operador sem linha vê "—".
- O cartão "Férias" não mostra licenças nem períodos de anos anteriores.

## 4. Código e testes

- `src/pages/InicioPage.tsx`, `src/data/useResumoUsuario.ts` (vista pessoal), `src/data/useResumoGerente.ts` (resumo operacional e vista do Gerente), `src/lib/gerarRelatorioSemanal.ts` (`HORARIO_TURNO`), `src/lib/datas.ts`.
- Testes: `tests/camada2-regras/datas.test.ts`; nenhum teste automático cobre a página em si.
