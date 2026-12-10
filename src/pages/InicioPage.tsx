import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, ClipboardCheck, FileText, ListChecks, UsersRound } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { useUsuarios } from '@/data/useUsuarios'
import { useResumoUsuario, LIMITE_FERIAS_ANUAL } from '@/data/useResumoUsuario'
import { useResumoGerente, type AusenciaComSemanas, type FeriadoDoAno, type PeriodoFeriasEquipe } from '@/data/useResumoGerente'
import { HORARIO_TURNO } from '@/lib/gerarRelatorioSemanal'
import {
  adicionarDias,
  agora,
  diasUteis,
  ehFimDeSemana,
  formatarDataPT,
  paraISO,
  proximaSextaISO,
  semanasTocadas,
} from '@/lib/datas'
import type { TurnoTipo, Usuario } from '@/types/database'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Turno a mostrar para um dia específico, respeitando a convenção de
 * fim de semana (só o H3 trabalha aos sábados/domingos). */
function valorTurnoDoDia(turno: TurnoTipo | null, diaISO: string): { valor: string; detalhe?: string } {
  if (turno === null) return { valor: '—' }
  if (ehFimDeSemana(diaISO) && turno !== 'H3') return { valor: 'Fim de semana' }
  return { valor: turno, detalhe: HORARIO_TURNO[turno] }
}

const ATALHOS_GERENTE = [
  { to: '/escala', titulo: 'Escala do mês', detalhe: 'Turnos e férias', Icone: CalendarDays, fundo: 'bg-brand-purple-soft', cor: 'text-brand-purple-strong' },
  { to: '/plano', titulo: 'Plano de fim de semana', detalhe: 'Preparação do serviço', Icone: ClipboardCheck, fundo: 'bg-brand-amber-soft', cor: 'text-brand-amber-strong' },
  { to: '/checklist', titulo: 'Checklist ativo', detalhe: 'Execução das tarefas', Icone: ListChecks, fundo: 'bg-zinc-100', cor: 'text-brand-plum-raised' },
  { to: '/relatorios', titulo: 'Relatórios semanais', detalhe: 'Síntese operacional', Icone: FileText, fundo: 'bg-brand-purple-soft', cor: 'text-brand-purple-strong' },
]

interface LinhaEquipe {
  id: string
  nome: string
  dias: number
}

/** As férias do próprio Gerente são geridas fora desta app — só a
 * equipa entra nas listas do cockpit. Ordenado por dias (desc.), o
 * pedido é destacar quem tem mais pendente por aprovar primeiro. */
function listaEquipePorDias(mapa: Map<string, number>, usuarios: Usuario[]): LinhaEquipe[] {
  return usuarios
    .filter((u) => u.ativo && u.perfil !== 'GERENTE')
    .map((u) => ({ id: u.id, nome: u.nome, dias: mapa.get(u.id) ?? 0 }))
    .sort((a, b) => b.dias - a.dias || a.nome.localeCompare(b.nome))
}

function ListaEquipe({
  titulo,
  dados,
  destacarNaoZero,
  onClicarPessoa,
}: {
  titulo?: string
  dados: LinhaEquipe[]
  destacarNaoZero?: boolean
  onClicarPessoa: (id: string, nome: string) => void
}) {
  return (
    <div className="flex h-full flex-col gap-2.5">
      {titulo && <div className="text-xs font-bold tracking-wide text-zinc-500 uppercase">{titulo}</div>}
      <div className="flex flex-col gap-0.5">
        {dados.length === 0 ? (
          <p className="text-sm text-zinc-400">Sem equipa ativa.</p>
        ) : (
          dados.map((d) => (
            <button
              key={d.id}
              className="flex items-center justify-between rounded-md px-1 py-0.5 text-left text-sm hover:bg-zinc-50"
              onClick={() => onClicarPessoa(d.id, d.nome)}
            >
              <span className="text-zinc-700 underline decoration-zinc-200 decoration-dotted underline-offset-2">{d.nome}</span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  d.dias === 0 ? 'text-zinc-300' : destacarNaoZero ? 'text-amber-600' : 'text-zinc-900'
                )}
              >
                {d.dias}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

export function InicioPage() {
  const { usuario, ehGerenteOuDelegado } = useAuth()
  // Alterar um plantonista já confirmado é exclusivo do Gerente
  // titular — um delegado só pode fazer a primeira escolha, quando
  // ainda não há ninguém (RLS: plantao_voluntarios_update_titular).
  const ehGerenteTitular = usuario?.perfil === 'GERENTE'
  const { usuarios, aCarregar: aCarregarUsuarios } = useUsuarios()
  const resumo = useResumoUsuario(usuario?.id)
  const gerente = useResumoGerente(true, ehGerenteOuDelegado)
  // Chave composta "feriasId:semanaInicio" — cada semana de cada
  // ausência decide-se de forma independente.
  const [aConfirmar, setAConfirmar] = useState<string | null>(null)
  const [escolhendoPara, setEscolhendoPara] = useState<string | null>(null)
  const [erroSubstituto, setErroSubstituto] = useState<string | null>(null)
  const [aConfirmarPlantao, setAConfirmarPlantao] = useState<string | null>(null)
  const [escolhendoPlantaoPara, setEscolhendoPlantaoPara] = useState<string | null>(null)
  const [erroPlantao, setErroPlantao] = useState<string | null>(null)
  const [detalhePessoa, setDetalhePessoa] = useState<{
    nome: string
    status: 'APROVADA' | 'PENDENTE'
    periodos: PeriodoFeriasEquipe[]
  } | null>(null)

  const hoje = agora()
  const hojeISO = paraISO(hoje)
  const proximaSexta = proximaSextaISO(hoje)
  const proximaQuinta = paraISO(adicionarDias(new Date(proximaSexta + 'T00:00:00'), 6))

  const nomeDe = (id: string) => usuarios.find((u) => u.id === id)?.nome ?? id

  const totalFerias = resumo.feriasAprovadasDias + resumo.feriasPendentesDias
  const corBarraFerias =
    totalFerias >= LIMITE_FERIAS_ANUAL ? 'bg-red-500' : totalFerias >= LIMITE_FERIAS_ANUAL * 0.75 ? 'bg-amber-500' : 'bg-emerald-500'

  const turnoHoje = valorTurnoDoDia(resumo.turnoAtual, hojeISO)
  const turnoProxima = valorTurnoDoDia(resumo.turnoProximaSemana, proximaSexta)
  const atalhosVisiveis = ehGerenteOuDelegado ? ATALHOS_GERENTE : ATALHOS_GERENTE.filter((atalho) => atalho.to !== '/relatorios')

  // Ao fim de semana o H3 já cobre o dia inteiro sozinho, como num fim
  // de semana comum — não há plantão a confirmar, por isso a lista só
  // mostra feriados em dias úteis.
  const feriadosFuturos = gerente.feriadosDoAno.filter((f) => f.data >= hojeISO && !ehFimDeSemana(f.data))

  // Desativar alguém não mexe nas férias já aprovadas em seu nome —
  // sem este filtro, a pessoa continuava a aparecer aqui a pedir
  // substituto indefinidamente, mesmo depois de já ter saído da equipa.
  const idsAtivos = new Set(usuarios.filter((u) => u.ativo).map((u) => u.id))
  const nomeH3ProximaSemana = gerente.aCarregar || aCarregarUsuarios
    ? 'A carregar…'
    : gerente.operadorH3ProximaSemanaId && idsAtivos.has(gerente.operadorH3ProximaSemanaId)
      ? nomeDe(gerente.operadorH3ProximaSemanaId)
      : 'Por atribuir'
  const ausenciasHojeEquipaAtiva = gerente.ausenciasHoje.filter((f) => idsAtivos.has(f.usuario_id))
  const ausenciasProximaSemanaEquipaAtiva = gerente.ausenciasProximaSemana.filter((f) => idsAtivos.has(f.usuario_id))

  function abrirDetalhePessoa(id: string, nome: string, status: 'APROVADA' | 'PENDENTE') {
    const periodos = gerente.feriasEquipeAno
      .filter((f) => f.usuario_id === id && f.status === status)
      .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
    setDetalhePessoa({ nome, status, periodos })
  }

  async function escolherSubstitutoSemana(feriasId: number, semanaInicio: string, substitutoId: string | null) {
    if (!usuario) return
    const chave = `${feriasId}:${semanaInicio}`
    setAConfirmar(chave)
    setErroSubstituto(null)
    const { error } = await gerente.confirmarSubstitutoSemana(feriasId, semanaInicio, substitutoId, usuario.id)
    setAConfirmar(null)
    if (error) setErroSubstituto(error)
    else setEscolhendoPara(null)
  }

  async function escolherPlantonista(dataFeriado: string, usuarioId: string, jaConfirmado: boolean) {
    if (!usuario) return
    setAConfirmarPlantao(dataFeriado)
    setErroPlantao(null)
    const { error } = jaConfirmado
      ? await gerente.alterarPlantonista(dataFeriado, usuarioId, usuario.id)
      : await gerente.confirmarPlantonista(dataFeriado, usuarioId, usuario.id)
    setAConfirmarPlantao(null)
    if (error) setErroPlantao(error)
    else setEscolhendoPlantaoPara(null)
  }

  function LinhaFeriado({ f }: { f: FeriadoDoAno }) {
    const aEscolher = escolhendoPlantaoPara === f.data
    const candidatos = usuarios.filter((u) => u.ativo)
    // Sem ninguém ainda: Gerente ou delegado escolhe. Já confirmado:
    // só o titular pode trocar (RLS reforça a mesma fronteira).
    const podeAgir = f.plantonistaId ? ehGerenteTitular : ehGerenteOuDelegado

    return (
      <li className="flex flex-col gap-1.5 border-b border-zinc-100 py-2 last:border-b-0">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-zinc-700">
            {f.nome} · {formatarDataPT(f.data)}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Só depois de a lista de utilizadores carregar: sem ela ninguém conta
                como ativo, e o aviso ia aparecer em todos os feriados. */}
            {f.plantonistaId &&
              !aCarregarUsuarios &&
              (idsAtivos.has(f.plantonistaId) ? (
                <span className="inline-flex items-center rounded-md border border-emerald-100 bg-emerald-50 px-1.5 py-0.5 text-[0.65rem] font-medium whitespace-nowrap text-emerald-700">
                  Plantonista: {nomeDe(f.plantonistaId)}
                </span>
              ) : (
                // A linha do plantão continua gravada (por isso "Alterar" usa
                // o caminho de update, não um insert que colidiria com ela) —
                // só deixa de se mostrar o nome de quem já saiu da equipa.
                <span className="inline-flex items-center rounded-md border border-amber-100 bg-amber-50 px-1.5 py-0.5 text-[0.65rem] font-medium whitespace-nowrap text-amber-700">
                  Plantonista já não está na equipa
                </span>
              ))}
            {podeAgir && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="xs"
                    variant={f.plantonistaId ? 'ghost' : 'secondary'}
                    onClick={() => {
                      setEscolhendoPlantaoPara(aEscolher ? null : f.data)
                      setErroPlantao(null)
                    }}
                  >
                    {f.plantonistaId ? 'Alterar' : 'Confirmar plantonista'}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {f.plantonistaId
                    ? 'Escolhe outra pessoa para cobrir este feriado'
                    : 'Abre a lista da equipa para escolheres quem fica de plantão neste feriado'}
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
        {aEscolher && (
          <div className="flex flex-wrap gap-1.5 pl-1">
            {candidatos.map((u) => (
              <Button
                key={u.id}
                size="xs"
                variant="ghost"
                onClick={() => escolherPlantonista(f.data, u.id, f.plantonistaId !== null)}
                disabled={aConfirmarPlantao === f.data}
              >
                {aConfirmarPlantao === f.data ? '…' : u.nome}
              </Button>
            ))}
          </div>
        )}
        {aEscolher && erroPlantao && <p className="pl-1 text-xs text-red-600">{erroPlantao}</p>}
      </li>
    )
  }

  function LinhaAusencia({ f }: { f: AusenciaComSemanas }) {
    const candidatos = usuarios.filter((u) => u.ativo && u.id !== f.usuario_id)
    const semanas = semanasTocadas(f.data_inicio, f.data_fim)

    return (
      <li className="flex flex-col gap-1.5 border-b border-zinc-100 py-2 last:border-b-0">
        <div className="text-sm text-zinc-700">
          {nomeDe(f.usuario_id)} · {formatarDataPT(f.data_inicio)} a {formatarDataPT(f.data_fim)}
        </div>
        <div className="flex flex-col gap-1.5 pl-1">
          {semanas.map((semana) => {
            const decisaoGravada = f.ferias_semanas.find((fs) => fs.semana_inicio === semana.semanaInicio)
            // Um substituto que entretanto saiu da equipa já não cobre nada:
            // a semana volta a "por decidir" (confirmar de novo faz upsert
            // sobre a mesma linha). "Sem substituto" (substituto_id nulo) é
            // uma decisão válida e mantém-se.
            const decisao =
              decisaoGravada && (decisaoGravada.substituto_id === null || idsAtivos.has(decisaoGravada.substituto_id))
                ? decisaoGravada
                : undefined
            const chave = `${f.id}:${semana.semanaInicio}`
            const aEscolher = escolhendoPara === chave
            const rotuloSemana =
              semana.inicio === semana.fim
                ? formatarDataPT(semana.inicio)
                : `${formatarDataPT(semana.inicio)} a ${formatarDataPT(semana.fim)}`

            return (
              <div key={semana.semanaInicio} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-zinc-500">{rotuloSemana}</span>
                  {decisao ? (
                    decisao.substituto_id ? (
                      <span className="inline-flex items-center rounded-md border border-emerald-100 bg-emerald-50 px-1.5 py-0.5 text-[0.65rem] font-medium whitespace-nowrap text-emerald-700">
                        Substituto: {nomeDe(decisao.substituto_id)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[0.65rem] font-medium whitespace-nowrap text-zinc-500">
                        Sem substituto
                      </span>
                    )
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => {
                            setEscolhendoPara(aEscolher ? null : chave)
                            setErroSubstituto(null)
                          }}
                        >
                          Confirmar substituto
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Abre a lista da equipa para escolheres quem cobre esta semana — aparece já na Escala do Mês</TooltipContent>
                    </Tooltip>
                  )}
                </div>
                {aEscolher && (
                  <div className="flex flex-wrap gap-1.5 pl-1">
                    {candidatos.map((u) => (
                      <Button
                        key={u.id}
                        size="xs"
                        variant="ghost"
                        onClick={() => escolherSubstitutoSemana(f.id, semana.semanaInicio, u.id)}
                        disabled={aConfirmar === chave}
                      >
                        {aConfirmar === chave ? '…' : u.nome}
                      </Button>
                    ))}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => escolherSubstitutoSemana(f.id, semana.semanaInicio, null)}
                          disabled={aConfirmar === chave}
                        >
                          {aConfirmar === chave ? '…' : 'Nenhum'}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Regista que esta semana não precisa de substituto</TooltipContent>
                    </Tooltip>
                  </div>
                )}
                {aEscolher && erroSubstituto && <p className="pl-1 text-xs text-red-600">{erroSubstituto}</p>}
              </div>
            )
          })}
        </div>
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="dashboard-masthead flex min-h-[176px] items-end justify-between gap-6 rounded-xl px-8 py-7 text-white">
        <div className="relative z-10">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-white/70">
            <span className="size-2 rounded-full bg-brand-amber" />
            CENTRO DE OPERAÇÕES · MONTEPIO
          </div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em]">Bem-vindo, {usuario?.nome ?? '—'}</h1>
          <p className="mt-2 text-sm text-white/75">Resumo da equipa e do serviço para hoje.</p>
        </div>
        <div className="relative z-10 hidden min-w-[150px] rounded-lg border border-white/20 bg-white/[0.08] px-4 py-3 text-right xl:block">
          <div className="text-[10px] font-semibold tracking-[0.16em] text-white/60">DATA OPERACIONAL</div>
          <div className="mt-1 text-sm font-medium tabular-nums text-white">{formatarDataPT(hojeISO)}</div>
        </div>
      </section>

      <nav aria-label="Atalhos de gestão" className={cn('grid gap-3', ehGerenteOuDelegado ? 'grid-cols-4' : 'grid-cols-3')}>
        {atalhosVisiveis.map(({ to, titulo, detalhe, Icone, fundo, cor }) => (
          <Link
            key={to}
            to={to}
            className="group flex min-h-[82px] items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-[var(--shadow-card)] transition duration-150 hover:-translate-y-0.5 hover:border-brand-purple-strong/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple-strong focus-visible:ring-offset-2"
          >
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', fundo, cor)}>
              <Icone aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-tight text-zinc-900">{titulo}</span>
              <span className="mt-1 block text-xs text-zinc-500">{detalhe}</span>
            </span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-brand-purple-strong" />
          </Link>
        ))}
      </nav>

      {ehGerenteOuDelegado ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="dashboard-section-title text-lg font-semibold text-zinc-900">Visão operacional</h2>
              <p className="mt-1 text-sm text-zinc-500">Cobertura, ausências e decisões da equipa.</p>
            </div>
            <span className="pb-0.5 text-xs text-zinc-500">Dados atualizados em tempo real</span>
          </div>

          <div className="grid grid-cols-12 items-stretch gap-5">
            <Card className="dashboard-kpi dashboard-kpi--plum col-span-7 border-zinc-200/80 shadow-[var(--shadow-card)]">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-purple-soft text-brand-purple-strong">
                  <CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <CardTitle className="text-base font-semibold">Próxima semana</CardTitle>
                  <CardDescription>{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</CardDescription>
                </div>
                <span className="rounded-full border border-brand-purple-strong/15 bg-brand-purple-soft px-2.5 py-1 text-[11px] font-semibold tracking-wide text-brand-purple-strong">
                  COBERTURA
                </span>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 pt-4">
                <div className="flex min-h-[142px] flex-col justify-center rounded-lg border border-zinc-200/70 bg-zinc-50/80 px-5 py-4">
                  <div className="text-[11px] font-semibold tracking-[0.14em] text-zinc-500 uppercase">O teu turno</div>
                  <div className="mt-2 text-3xl font-bold tracking-tight text-zinc-900">{turnoProxima.valor}</div>
                  {turnoProxima.detalhe && <div className="mt-1 text-sm font-medium text-zinc-600">{turnoProxima.detalhe}</div>}
                  <div className="mt-2 text-xs text-zinc-500">{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                </div>
                <div className="relative flex min-h-[142px] items-center rounded-lg border border-brand-purple-strong/15 bg-gradient-to-br from-white via-brand-purple-soft/70 to-brand-amber-soft/60 px-5 py-4">
                  <span aria-hidden="true" className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b from-brand-amber via-[#bd72a5] to-brand-purple-strong" />
                  <div className="min-w-0 pl-1">
                    <div className="text-[11px] font-semibold tracking-[0.14em] text-brand-purple-strong uppercase">Execução do turno</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-brand-plum">H3</span>
                      <span className="text-xs font-medium text-zinc-500">Turno operacional</span>
                    </div>
                    <div aria-live="polite" className="mt-1 truncate text-lg font-semibold text-zinc-900">{nomeH3ProximaSemana}</div>
                    <div className="mt-1 text-sm font-medium text-zinc-600">{HORARIO_TURNO.H3}</div>
                    <div className="mt-1 text-xs text-zinc-500">{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="dashboard-panel dashboard-panel--amber col-span-5">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-amber-soft text-brand-amber-strong">
                  <UsersRound aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </span>
                <div>
                  <CardTitle className="text-base font-semibold">Férias por aprovar</CardTitle>
                  <CardDescription>Pedidos pendentes da equipa ativa</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <ListaEquipe
                  titulo="Por colaborador"
                  dados={listaEquipePorDias(gerente.feriasPendentesPorPessoa, usuarios)}
                  destacarNaoZero
                  onClicarPessoa={(id, nome) => abrirDetalhePessoa(id, nome, 'PENDENTE')}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-12 items-start gap-5">
            <Card className="dashboard-panel col-span-7">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-brand-plum-raised">
                  <CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </span>
                <div>
                  <CardTitle className="text-base font-semibold">Ausências da equipa</CardTitle>
                  <CardDescription>Elementos ativos · períodos aprovados</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-5 pt-4">
                <section aria-labelledby="ausencias-hoje-titulo">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 id="ausencias-hoje-titulo" className="text-xs font-bold tracking-wide text-zinc-600 uppercase">Hoje</h3>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-600">{ausenciasHojeEquipaAtiva.length}</span>
                  </div>
                  {ausenciasHojeEquipaAtiva.length === 0 ? (
                    <p className="rounded-lg bg-zinc-50 px-3 py-3 text-sm text-zinc-500">Ninguém ausente hoje.</p>
                  ) : (
                    <ul>{ausenciasHojeEquipaAtiva.map((f) => <LinhaAusencia key={f.id} f={f} />)}</ul>
                  )}
                </section>
                <section aria-labelledby="ausencias-proxima-titulo" className="border-l border-zinc-100 pl-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 id="ausencias-proxima-titulo" className="text-xs font-bold tracking-wide text-zinc-600 uppercase">Próxima semana</h3>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-600">{ausenciasProximaSemanaEquipaAtiva.length}</span>
                  </div>
                  <div className="mb-2 text-xs text-zinc-500">{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                  {ausenciasProximaSemanaEquipaAtiva.length === 0 ? (
                    <p className="rounded-lg bg-zinc-50 px-3 py-3 text-sm text-zinc-500">Ninguém ausente na próxima semana.</p>
                  ) : (
                    <ul>{ausenciasProximaSemanaEquipaAtiva.map((f) => <LinhaAusencia key={f.id} f={f} />)}</ul>
                  )}
                </section>
              </CardContent>
            </Card>

            <Card className="dashboard-panel dashboard-panel--purple col-span-5">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-purple-soft text-brand-purple-strong">
                  <UsersRound aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </span>
                <div>
                  <CardTitle className="text-base font-semibold">Férias aprovadas</CardTitle>
                  <CardDescription>Distribuição anual da equipa ativa</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <ListaEquipe
                  titulo="Dias úteis por colaborador"
                  dados={listaEquipePorDias(gerente.feriasAprovadasPorPessoa, usuarios)}
                  onClicarPessoa={(id, nome) => abrirDetalhePessoa(id, nome, 'APROVADA')}
                />
              </CardContent>
            </Card>
          </div>

        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="dashboard-section-title text-lg font-semibold text-zinc-900">Visão operacional</h2>
              <p className="mt-1 text-sm text-zinc-500">O teu turno, as tuas férias e o estado geral da equipa.</p>
            </div>
            <span className="pb-0.5 text-xs text-zinc-500">Dados atualizados em tempo real</span>
          </div>

          <div className="grid grid-cols-12 items-stretch gap-5">
            <Card className="dashboard-kpi dashboard-kpi--plum col-span-7 border-zinc-200/80 shadow-[var(--shadow-card)]">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-purple-soft text-brand-purple-strong">
                  <CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <CardTitle className="text-base font-semibold">Próxima semana</CardTitle>
                  <CardDescription>{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</CardDescription>
                </div>
                <span className="rounded-full border border-brand-purple-strong/15 bg-brand-purple-soft px-2.5 py-1 text-[11px] font-semibold tracking-wide text-brand-purple-strong">COBERTURA</span>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 pt-4">
                <div className="flex min-h-[142px] flex-col justify-center rounded-lg border border-zinc-200/70 bg-zinc-50/80 px-5 py-4">
                  <div className="text-[11px] font-semibold tracking-[0.14em] text-zinc-500 uppercase">O teu turno</div>
                  <div className="mt-2 text-3xl font-bold tracking-tight text-zinc-900">{turnoProxima.valor}</div>
                  {turnoProxima.detalhe && <div className="mt-1 text-sm font-medium text-zinc-600">{turnoProxima.detalhe}</div>}
                  <div className="mt-2 text-xs text-zinc-500">{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                </div>
                <div className="relative flex min-h-[142px] items-center rounded-lg border border-brand-purple-strong/15 bg-gradient-to-br from-white via-brand-purple-soft/70 to-brand-amber-soft/60 px-5 py-4">
                  <span aria-hidden="true" className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b from-brand-amber via-[#bd72a5] to-brand-purple-strong" />
                  <div className="min-w-0 pl-1">
                    <div className="text-[11px] font-semibold tracking-[0.14em] text-brand-purple-strong uppercase">Execução do turno</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-brand-plum">H3</span>
                      <span className="text-xs font-medium text-zinc-500">Turno operacional</span>
                    </div>
                    <div aria-live="polite" className="mt-1 truncate text-lg font-semibold text-zinc-900">{nomeH3ProximaSemana}</div>
                    <div className="mt-1 text-sm font-medium text-zinc-600">{HORARIO_TURNO.H3}</div>
                    <div className="mt-1 text-xs text-zinc-500">{formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="col-span-5 grid grid-cols-2 gap-4">
              <Card className="dashboard-kpi dashboard-kpi--purple">
                <CardContent className="pt-5">
                  <div className="flex flex-col gap-2">
                    <div className="text-xs font-bold tracking-wide text-zinc-500 uppercase">Turno atual</div>
                    <div className={cn('font-bold text-zinc-900', resumo.emFeriasHoje ? 'text-2xl' : 'text-3xl')}>
                      {resumo.emFeriasHoje ? 'Férias' : turnoHoje.valor}
                    </div>
                    {!resumo.emFeriasHoje && turnoHoje.detalhe && <div className="text-xs text-zinc-500">{turnoHoje.detalhe}</div>}
                    <div className="text-xs text-zinc-500">{formatarDataPT(hojeISO)}</div>
                  </div>
                </CardContent>
              </Card>
              <Card className="dashboard-kpi dashboard-kpi--amber">
                <CardContent className="pt-5">
                  <div className="flex flex-col gap-2">
                    <div className="text-xs font-bold tracking-wide text-zinc-500 uppercase">As tuas férias · {hoje.getFullYear()}</div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold text-zinc-900">{totalFerias}</span>
                      <span className="text-xs text-zinc-500">de {LIMITE_FERIAS_ANUAL} dias</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                      <div className={cn('h-full rounded-full', corBarraFerias)} style={{ width: `${Math.min(100, (totalFerias / LIMITE_FERIAS_ANUAL) * 100)}%` }} />
                    </div>
                    <div className="text-xs leading-relaxed text-zinc-600">{resumo.feriasAprovadasDias} aprovados<br />{resumo.feriasPendentesDias} por aprovar</div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-12 items-start gap-5">
            <Card className="dashboard-panel col-span-7">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-brand-plum-raised"><CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} /></span>
                <div>
                  <CardTitle className="text-base font-semibold">Ausências da equipa</CardTitle>
                  <CardDescription>Contagem agregada · sem identificação individual</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-5 pt-4">
                <div className="rounded-lg bg-zinc-50 px-4 py-3">
                  <div className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">Hoje</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{new Set(ausenciasHojeEquipaAtiva.map((f) => f.usuario_id)).size}</div>
                  <div className="text-sm text-zinc-500">pessoas ausentes</div>
                </div>
                <div className="rounded-lg bg-zinc-50 px-4 py-3">
                  <div className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">Próxima semana</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{new Set(ausenciasProximaSemanaEquipaAtiva.map((f) => f.usuario_id)).size}</div>
                  <div className="text-sm text-zinc-500">pessoas ausentes · {formatarDataPT(proximaSexta)} a {formatarDataPT(proximaQuinta)}</div>
                </div>
              </CardContent>
            </Card>

            <Card className="dashboard-panel dashboard-panel--purple col-span-5">
              <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-purple-soft text-brand-purple-strong"><CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} /></span>
                <div>
                  <CardTitle className="text-base font-semibold">Férias aprovadas · tuas</CardTitle>
                  <CardDescription>{resumo.feriasAprovadasDias} dias úteis no ano corrente</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="pt-3">
                {resumo.feriasAprovadasPeriodos.length === 0 ? (
                  <p className="rounded-lg bg-zinc-50 px-3 py-3 text-sm text-zinc-500">Ainda não tens férias aprovadas este ano.</p>
                ) : (
                  <ul className="max-h-52 divide-y divide-zinc-100 overflow-auto pr-1">
                    {[...resumo.feriasAprovadasPeriodos].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="text-zinc-700">{formatarDataPT(p.data_inicio)}{p.data_inicio !== p.data_fim && <> a {formatarDataPT(p.data_fim)}</>}</span>
                        <span className="shrink-0 font-medium tabular-nums text-zinc-500">{diasUteis(p.data_inicio, p.data_fim)} dias</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <Card className="dashboard-panel">
        <CardHeader className="flex grid-cols-none grid-rows-none flex-row items-center gap-3 border-b border-zinc-100 pb-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-amber-soft text-brand-amber-strong">
            <CalendarDays aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <div>
            <CardTitle className="text-base font-semibold">Plantão de feriados</CardTitle>
            <CardDescription>{ehGerenteOuDelegado ? 'Confirmação da cobertura nos próximos feriados úteis' : 'Informação sobre os próximos feriados úteis e cobertura'}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          {feriadosFuturos.length === 0 ? (
            <p className="rounded-lg bg-zinc-50 px-3 py-3 text-sm text-zinc-500">Sem feriados a partir de hoje este ano.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-x-6">
              {feriadosFuturos.map((f) => <LinhaFeriado key={f.data} f={f} />)}
            </ul>
          )}
        </CardContent>
      </Card>

      {detalhePessoa && (
        <Dialog open onOpenChange={(aberto) => !aberto && setDetalhePessoa(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{detalhePessoa.nome}</DialogTitle>
              <DialogDescription>
                Férias {detalhePessoa.status === 'APROVADA' ? 'aprovadas' : 'por aprovar'} em {hoje.getFullYear()}
              </DialogDescription>
            </DialogHeader>
            {detalhePessoa.periodos.length === 0 ? (
              <p className="text-sm text-zinc-400">Sem períodos.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {detalhePessoa.periodos.map((p) => (
                  <div key={p.id} className="flex items-center justify-between border-b border-zinc-100 pb-1.5 text-sm last:border-b-0">
                    <span className="text-zinc-700">
                      {formatarDataPT(p.data_inicio)}
                      {p.data_inicio !== p.data_fim && <> a {formatarDataPT(p.data_fim)}</>}
                    </span>
                    <span className="text-zinc-500 tabular-nums">{diasUteis(p.data_inicio, p.data_fim)}d</span>
                  </div>
                ))}
                {(() => {
                  const total = detalhePessoa.periodos.reduce((soma, p) => soma + diasUteis(p.data_inicio, p.data_fim), 0)
                  return (
                    <div className="flex items-center justify-between pt-1 text-sm font-semibold">
                      <span className="text-zinc-900">Total</span>
                      <span className={cn('tabular-nums', total > LIMITE_FERIAS_ANUAL ? 'text-red-600' : 'text-zinc-900')}>
                        {total} dias
                      </span>
                    </div>
                  )
                })()}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
