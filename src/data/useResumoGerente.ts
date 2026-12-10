import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { adicionarDias, agora, diasUteis, paraISO, proximaSextaISO } from '../lib/datas'
import type { AusenciaComSemanas, Ferias } from '../types/database'

export type { AusenciaComSemanas }

/** Feriado do ano com o plantonista atual, se já houver algum
 * confirmado — plantonistaId nulo significa ainda por decidir, não
 * "sem ninguém disponível". */
export interface FeriadoDoAno {
  data: string
  nome: string
  tipo: string
  plantonistaId: string | null
}

export type PeriodoFeriasEquipe = Pick<Ferias, 'id' | 'usuario_id' | 'status' | 'data_inicio' | 'data_fim'>

interface ResumoGerente {
  feriadosDoAno: FeriadoDoAno[]
  operadorH3ProximaSemanaId: string | null
  ausenciasHoje: AusenciaComSemanas[]
  ausenciasProximaSemana: AusenciaComSemanas[]
  feriasAprovadasPorPessoa: Map<string, number>
  feriasPendentesPorPessoa: Map<string, number>
  feriasEquipeAno: PeriodoFeriasEquipe[]
  aCarregar: boolean
  confirmarSubstitutoSemana: (
    feriasId: number,
    semanaInicio: string,
    substitutoId: string | null,
    confirmadoPor: string
  ) => Promise<{ error: string | null }>
  /** Primeira escolha, quando ainda não há ninguém confirmado —
   * aberta a Gerente/delegado (RLS: plantao_voluntarios_insert_gerente). */
  confirmarPlantonista: (dataFeriado: string, usuarioId: string, confirmadoPor: string) => Promise<{ error: string | null }>
  /** Troca de quem já está confirmado — exclusiva do Gerente titular
   * (RLS: plantao_voluntarios_update_titular, migração 0027). */
  alterarPlantonista: (dataFeriado: string, usuarioId: string, confirmadoPor: string) => Promise<{ error: string | null }>
}

/**
 * Resumo operacional partilhado na página Início: feriados nacionais/
 * municipais sem ninguém confirmado para plantão, e quem da equipa
 * está ou vai estar ausente (hoje / próxima semana administrativa),
 * com a ação de escolher quem cobre a ausência — por semana civil
 * (Segunda a Sexta), já que uma ausência longa pode precisar de gente
 * diferente, ou ninguém, em cada semana (ver migração 0025).
 *
 * `ativo` permite suspender as consultas; `carregarResumoEquipa` evita
 * descarregar a distribuição anual de férias quando a página mostra
 * apenas os dados pessoais e as contagens agregadas.
 */
export function useResumoGerente(ativo: boolean, carregarResumoEquipa = ativo): ResumoGerente {
  const [feriadosDoAno, setFeriadosDoAno] = useState<FeriadoDoAno[]>([])
  const [operadorH3ProximaSemanaId, setOperadorH3ProximaSemanaId] = useState<string | null>(null)
  const [ausenciasHoje, setAusenciasHoje] = useState<AusenciaComSemanas[]>([])
  const [ausenciasProximaSemana, setAusenciasProximaSemana] = useState<AusenciaComSemanas[]>([])
  const [feriasAprovadasPorPessoa, setFeriasAprovadasPorPessoa] = useState<Map<string, number>>(new Map())
  const [feriasPendentesPorPessoa, setFeriasPendentesPorPessoa] = useState<Map<string, number>>(new Map())
  const [feriasEquipeAno, setFeriasEquipeAno] = useState<PeriodoFeriasEquipe[]>([])
  const [aCarregar, setACarregar] = useState(true)

  const idCarregamentoRef = useRef(0)

  useEffect(() => {
    if (!ativo) {
      setACarregar(false)
      return
    }
    let cancelado = false

    async function carregar() {
      const meuId = ++idCarregamentoRef.current
      setACarregar(true)

      const hoje = agora()
      const hojeISO = paraISO(hoje)
      const proximaSexta = proximaSextaISO(hoje)
      const proximaQuinta = paraISO(adicionarDias(new Date(proximaSexta + 'T00:00:00'), 6))
      const semanaRefH3Proxima = paraISO(adicionarDias(new Date(proximaSexta + 'T00:00:00'), 1))
      // O relatório e o cartão Próxima Semana usam a segunda-feira civil
      // que mais se sobrepõe ao período sexta–quinta para resolver o
      // substituto da pessoa escalada em H3.
      const semanaCivilH3Proxima = paraISO(adicionarDias(new Date(proximaSexta + 'T00:00:00'), 3))
      const inicioAno = `${hoje.getFullYear()}-01-01`
      const fimAno = `${hoje.getFullYear()}-12-31`

      const consultaAusencias = supabase
        .from('ferias')
        .select('*, ferias_semanas(*)')
        .eq('status', 'APROVADA')
        .lte('data_inicio', proximaQuinta)
        .gte('data_fim', hojeISO)

      const [
        { data: dadosFeriados },
        { data: dadosPlantoes },
        { data: dadosAusencias },
        { data: dadosFeriasEquipe },
        { data: dadosEscalaH3Proxima },
      ] = await Promise.all([
          supabase.from('feriados_portugal').select('data, nome, tipo').gte('data', inicioAno).lte('data', fimAno).order('data'),
          supabase
            .from('plantao_voluntarios')
            .select('data_feriado, usuario_id')
            .eq('voluntario', true)
            .gte('data_feriado', inicioAno)
            .lte('data_feriado', fimAno),
          consultaAusencias,
          carregarResumoEquipa
            ? supabase
                .from('ferias')
                .select('id, usuario_id, status, data_inicio, data_fim')
                .eq('tipo', 'FERIAS')
                .in('status', ['APROVADA', 'PENDENTE'])
                .gte('data_inicio', inicioAno)
                .lte('data_inicio', fimAno)
            : Promise.resolve({ data: null }),
          supabase
            .from('escala_semanal')
            .select('usuario_id')
            .eq('semana_ref', semanaRefH3Proxima)
            .eq('turno', 'H3')
            .limit(1),
        ])

      if (cancelado || idCarregamentoRef.current !== meuId) return

      const plantonistaPorData = new Map(
        ((dadosPlantoes as { data_feriado: string; usuario_id: string }[]) ?? []).map((p) => [p.data_feriado, p.usuario_id])
      )
      setFeriadosDoAno(
        ((dadosFeriados as Omit<FeriadoDoAno, 'plantonistaId'>[]) ?? []).map((f) => ({
          ...f,
          plantonistaId: plantonistaPorData.get(f.data) ?? null,
        }))
      )

      const ausencias = (dadosAusencias as AusenciaComSemanas[]) ?? []
      const idH3Escalado = (dadosEscalaH3Proxima as { usuario_id: string }[] | null)?.[0]?.usuario_id
      const ausenciaH3 = idH3Escalado
        ? ausencias.find(
            (f) =>
              f.usuario_id === idH3Escalado &&
              f.data_inicio <= proximaQuinta &&
              f.data_fim >= proximaSexta
          )
        : undefined
      const decisaoSubstitutoH3 = ausenciaH3?.ferias_semanas.find((fs) => fs.semana_inicio === semanaCivilH3Proxima)
      setOperadorH3ProximaSemanaId(
        ausenciaH3 ? decisaoSubstitutoH3?.substituto_id ?? null : idH3Escalado ?? null
      )
      const hoje_ = ausencias.filter((f) => f.data_inicio <= hojeISO && f.data_fim >= hojeISO)
      const idsHoje = new Set(hoje_.map((f) => f.id))
      setAusenciasHoje(hoje_)
      // Exclui quem já aparece em "Hoje" — essa secção já mostra o
      // período completo da ausência (incluindo o regresso), por isso
      // repetir a mesma linha aqui não acrescenta informação, mesmo
      // quando o último dia da ausência coincide com o primeiro dia
      // desta janela (ex.: ausência até sexta, janela a começar nessa
      // mesma sexta).
      setAusenciasProximaSemana(
        ausencias.filter(
          (f) => !idsHoje.has(f.id) && f.data_inicio <= proximaQuinta && f.data_fim >= proximaSexta
        )
      )

      // Total de dias úteis de férias por pessoa este ano, aprovadas e
      // por aprovar em separado — para o cockpit do Gerente na Início.
      // Mesma contagem (dias_uteis, ano corrente) que useResumoUsuario
      // usa para o resumo pessoal, só que agregada por toda a equipa.
      // feriasEquipeAno fica com os períodos individuais (não só o
      // total), para o popup de detalhe por pessoa.
      const feriasEquipe = (dadosFeriasEquipe as PeriodoFeriasEquipe[]) ?? []
      const aprovadas = new Map<string, number>()
      const pendentes = new Map<string, number>()
      for (const f of feriasEquipe) {
        const mapa = f.status === 'APROVADA' ? aprovadas : pendentes
        mapa.set(f.usuario_id, (mapa.get(f.usuario_id) ?? 0) + diasUteis(f.data_inicio, f.data_fim))
      }
      setFeriasAprovadasPorPessoa(aprovadas)
      setFeriasPendentesPorPessoa(pendentes)
      setFeriasEquipeAno(feriasEquipe)

      setACarregar(false)
    }

    carregar()
    const canal = supabase
      .channel('resumo-gerente')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ferias' }, carregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ferias_semanas' }, carregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'escala_semanal' }, carregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plantao_voluntarios' }, carregar)
      .subscribe()

    return () => {
      cancelado = true
      supabase.removeChannel(canal)
    }
  }, [ativo, carregarResumoEquipa])

  // substitutoId a null grava a decisão "Nenhum" — distinto de ainda
  // não haver linha nenhuma para esta semana (por decidir).
  async function confirmarSubstitutoSemana(
    feriasId: number,
    semanaInicio: string,
    substitutoId: string | null,
    confirmadoPor: string
  ) {
    const { error } = await supabase.from('ferias_semanas').upsert(
      {
        ferias_id: feriasId,
        semana_inicio: semanaInicio,
        substituto_id: substitutoId,
        confirmado_por: confirmadoPor,
        confirmado_em: new Date().toISOString(),
      },
      { onConflict: 'ferias_id,semana_inicio' }
    )
    return { error: error?.message ?? null }
  }

  // Índice único parcial (voluntario=true) só permite um plantonista
  // confirmado por feriado — a escolha do Gerente entra nesse mesmo
  // balde, independentemente de a pessoa se ter oferecido ou ter sido
  // designada. Sem plantonista ainda: insert. Já há um: 23505.
  async function confirmarPlantonista(dataFeriado: string, usuarioId: string, confirmadoPor: string) {
    const { error } = await supabase.from('plantao_voluntarios').insert({
      data_feriado: dataFeriado,
      usuario_id: usuarioId,
      voluntario: true,
      confirmado_por: confirmadoPor,
      confirmado_em: new Date().toISOString(),
    })
    if (error?.code === '23505') {
      return { error: 'Este feriado já foi confirmado por outra pessoa entretanto.' }
    }
    return { error: error?.message ?? null }
  }

  // Update, nunca insert — já existe uma linha confirmada, só troca
  // quem é. RLS (plantao_voluntarios_update_titular) recusa isto a
  // quem não for o Gerente titular.
  async function alterarPlantonista(dataFeriado: string, usuarioId: string, confirmadoPor: string) {
    const { error } = await supabase
      .from('plantao_voluntarios')
      .update({ usuario_id: usuarioId, confirmado_por: confirmadoPor, confirmado_em: new Date().toISOString() })
      .eq('data_feriado', dataFeriado)
      .eq('voluntario', true)
    return { error: error?.message ?? null }
  }

  return {
    feriadosDoAno,
    operadorH3ProximaSemanaId,
    ausenciasHoje,
    ausenciasProximaSemana,
    feriasAprovadasPorPessoa,
    feriasPendentesPorPessoa,
    feriasEquipeAno,
    aCarregar,
    confirmarSubstitutoSemana,
    confirmarPlantonista,
    alterarPlantonista,
  }
}
