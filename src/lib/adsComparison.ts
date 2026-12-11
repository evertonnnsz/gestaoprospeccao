// Comparação do período selecionado com o período anterior de mesma duração
// (ex.: últimos 7 dias x os 7 dias antes deles) e resumo em texto para o cliente.
import { differenceInCalendarDays, format, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export type ComparableMetrics = {
  investimento: number;
  impressoes: number;
  alcance: number | null;
  frequencia: number | null;
  cliques: number;
  cpc: number | null;
  cpm: number | null;
  ctr: number | null;
  resultado: number | null;
  resultado_label: string;
  custo_por_resultado: number | null;
};

export type MetricKey =
  | 'investimento'
  | 'impressoes'
  | 'alcance'
  | 'frequencia'
  | 'cliques'
  | 'cpc'
  | 'cpm'
  | 'ctr'
  | 'resultado'
  | 'custo_por_resultado';

/** up = subir é bom, down = cair é bom, neutral = sem julgamento */
export const METRIC_DIRECTION: Record<MetricKey, 'up' | 'down' | 'neutral'> = {
  investimento: 'neutral',
  frequencia: 'neutral',
  impressoes: 'up',
  alcance: 'up',
  cliques: 'up',
  ctr: 'up',
  resultado: 'up',
  cpc: 'down',
  cpm: 'down',
  custo_por_resultado: 'down',
};

export type DateRange = { since: Date; until: Date };

const PRESET_DAYS: Record<string, number> = {
  last_7d: 7,
  last_14d: 14,
  last_30d: 30,
  last_90d: 90,
};

/**
 * Período atual e anterior. Os presets da Meta ("last_7d" etc.) não incluem o dia de hoje:
 * last_7d = de hoje-7 até ontem. O anterior é o bloco de mesma duração logo antes.
 */
export function getComparisonRanges(
  preset: string,
  customRange: { from?: Date; to?: Date },
  today: Date = new Date(),
): { current: DateRange; previous: DateRange } | null {
  let current: DateRange | null = null;

  if (preset === 'custom') {
    if (!customRange.from || !customRange.to) return null;
    current = { since: customRange.from, until: customRange.to };
  } else if (PRESET_DAYS[preset]) {
    const days = PRESET_DAYS[preset];
    current = { since: subDays(today, days), until: subDays(today, 1) };
  }
  if (!current) return null;

  const length = differenceInCalendarDays(current.until, current.since) + 1;
  const previous = {
    since: subDays(current.since, length),
    until: subDays(current.since, 1),
  };
  return { current, previous };
}

export const formatRange = (range: DateRange) =>
  `${format(range.since, 'dd/MM', { locale: ptBR })} a ${format(range.until, 'dd/MM', { locale: ptBR })}`;

export const rangeLengthDays = (range: DateRange) => differenceInCalendarDays(range.until, range.since) + 1;

export type Change =
  | { kind: 'pct'; value: number } // variação percentual (positiva = subiu)
  | { kind: 'new' } // antes era 0, agora tem valor
  | { kind: 'none' }; // sem base para comparar

export function computeChange(current?: number | null, previous?: number | null): Change {
  if (current === null || current === undefined || previous === null || previous === undefined) {
    return { kind: 'none' };
  }
  if (previous === 0) {
    return current === 0 ? { kind: 'none' } : { kind: 'new' };
  }
  return { kind: 'pct', value: ((current - previous) / Math.abs(previous)) * 100 };
}

/** good / bad / neutral para colorir a variação */
export function changeTone(key: MetricKey, change: Change): 'good' | 'bad' | 'neutral' {
  const direction = METRIC_DIRECTION[key];
  if (direction === 'neutral' || change.kind === 'none') return 'neutral';
  if (change.kind === 'new') return direction === 'up' ? 'good' : 'neutral';
  if (Math.abs(change.value) < 0.5) return 'neutral';
  const rose = change.value > 0;
  return (direction === 'up') === rose ? 'good' : 'bad';
}

export function formatPct(value: number): string {
  const abs = Math.abs(value);
  const digits = abs < 1 ? 1 : 0;
  return `${abs.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

/** "▲ 18%", "▼ 5%", "novo" ou "=" */
export function formatChangeShort(change: Change): string | null {
  if (change.kind === 'none') return null;
  if (change.kind === 'new') return 'novo';
  if (Math.abs(change.value) < 0.05) return 'sem variação';
  return `${change.value > 0 ? '▲' : '▼'} ${formatPct(change.value)}`;
}

/** Resultados só são comparáveis quando medem a mesma coisa (ex.: conversas x conversas). */
export const sameResultType = (a?: ComparableMetrics | null, b?: ComparableMetrics | null) =>
  !!a && !!b && (a.resultado_label || '') === (b.resultado_label || '');

const RESULT_KEYS: MetricKey[] = ['resultado', 'custo_por_resultado'];

/** Variação de uma métrica, ou "sem base" quando o tipo de resultado mudou entre os períodos. */
export function compareMetric(key: MetricKey, current: ComparableMetrics, previous: ComparableMetrics): Change {
  if (RESULT_KEYS.includes(key) && !sameResultType(current, previous)) return { kind: 'none' };
  return computeChange(current[key], previous[key]);
}

export const hasDelivery = (m?: ComparableMetrics | null) => !!m && (m.investimento > 0 || m.impressoes > 0);

// ---------- Resumo em texto ----------

const money = (value?: number | null) =>
  value === null || value === undefined ? '—' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const num = (value?: number | null, digits = 0) =>
  value === null || value === undefined
    ? '—'
    : value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const SIGNIFICANT = 10; // % mínimo para citar destaque ou ponto de atenção

const EXTRA_EXPLANATIONS: Record<'ctr' | 'cpc' | 'cpm', { good: string; bad: string; name: string }> = {
  ctr: {
    name: 'a taxa de cliques (CTR)',
    good: 'mais gente clicou depois de ver o anúncio',
    bad: 'proporcionalmente menos pessoas clicaram no anúncio',
  },
  cpc: {
    name: 'o custo por clique (CPC)',
    good: 'cada clique saiu mais barato',
    bad: 'cada clique ficou mais caro',
  },
  cpm: {
    name: 'o CPM',
    good: 'ficou mais barato aparecer para o público',
    bad: 'ficou mais caro aparecer para o público, algo comum quando a concorrência por anúncios aumenta',
  },
};

export function buildComparisonSummary(
  current: ComparableMetrics,
  previous: ComparableMetrics,
  isWeek: boolean,
): string {
  const now = isWeek ? 'Nesta semana' : 'Neste período';
  const before = isWeek ? 'na semana anterior' : 'no período anterior';

  if (!hasDelivery(current)) {
    return hasDelivery(previous)
      ? `${now} os anúncios não tiveram veiculação. ${isWeek ? 'Na semana anterior' : 'No período anterior'} foram investidos ${money(previous.investimento)}.`
      : `Não houve veiculação ${isWeek ? 'nesta semana nem na anterior' : 'neste período nem no anterior'}.`;
  }
  if (!hasDelivery(previous)) {
    return `Este é o primeiro período com anúncios rodando, então ainda não há base de comparação. A partir do próximo relatório já mostramos a evolução. 📈`;
  }

  const sentences: string[] = [];
  const label = (current.resultado_label || 'resultados').toLowerCase();

  // 1. Resultado principal e custo
  if (current.resultado !== null && !sameResultType(current, previous)) {
    sentences.push(
      `${now} tivemos *${num(current.resultado)} ${label}* (${money(current.custo_por_resultado)} cada). ${isWeek ? 'Na semana anterior' : 'No período anterior'} as campanhas tinham outro objetivo, então esse número não é comparado diretamente.`,
    );
  } else if (current.resultado !== null) {
    const r = computeChange(current.resultado, previous.resultado);
    let s = `${now} tivemos *${num(current.resultado)} ${label}*`;
    if (r.kind === 'pct') {
      s += Math.abs(r.value) < 1
        ? `, praticamente o mesmo número ${before}`
        : `, *${formatPct(r.value)} ${r.value > 0 ? 'a mais' : 'a menos'}* que ${before} (${num(previous.resultado)})`;
    } else if (r.kind === 'new') {
      s += `, contra nenhum ${before}`;
    }
    const c = computeChange(current.custo_por_resultado, previous.custo_por_resultado);
    if (c.kind === 'pct' && Math.abs(c.value) >= 1) {
      s += `, e cada resultado saiu *${formatPct(c.value)} mais ${c.value < 0 ? 'barato' : 'caro'}* (${money(current.custo_por_resultado)} contra ${money(previous.custo_por_resultado)})`;
    }
    sentences.push(`${s}.`);
  }

  // 2. Alcance
  if (current.alcance !== null) {
    const a = computeChange(current.alcance, previous.alcance);
    let s = `Os anúncios alcançaram *${num(current.alcance)} pessoas*`;
    if (a.kind === 'pct') {
      s += Math.abs(a.value) < 1
        ? `, quase o mesmo alcance ${before}`
        : `, ${formatPct(a.value)} ${a.value > 0 ? 'a mais' : 'a menos'} que ${before}`;
    }
    s += `, e apareceram ${num(current.impressoes)} vezes na tela.`;
    sentences.push(s);
  }

  // 3. Investimento, quando mudou bastante
  const inv = computeChange(current.investimento, previous.investimento);
  if (inv.kind === 'pct' && Math.abs(inv.value) >= 15) {
    sentences.push(
      `O investimento foi ${formatPct(inv.value)} ${inv.value > 0 ? 'maior' : 'menor'} (${money(current.investimento)} contra ${money(previous.investimento)}), o que influencia diretamente o volume de alcance e resultados.`,
    );
  }

  // 4. Um destaque positivo e um ponto de atenção entre CTR, CPC e CPM
  const extras = (['ctr', 'cpc', 'cpm'] as const)
    .map((key) => {
      const change = computeChange(current[key], previous[key]);
      if (change.kind !== 'pct') return null;
      const improvement = METRIC_DIRECTION[key] === 'up' ? change.value : -change.value;
      return { key, change: change.value, improvement };
    })
    .filter((item): item is { key: 'ctr' | 'cpc' | 'cpm'; change: number; improvement: number } => !!item);

  const best = [...extras].sort((a, b) => b.improvement - a.improvement)[0];
  if (best && best.improvement >= SIGNIFICANT) {
    const info = EXTRA_EXPLANATIONS[best.key];
    sentences.push(
      `✅ Destaque: ${info.name} ${best.change > 0 ? 'subiu' : 'caiu'} ${formatPct(best.change)}, ou seja, ${info.good}.`,
    );
  }
  const worst = [...extras].sort((a, b) => a.improvement - b.improvement)[0];
  if (worst && worst.improvement <= -SIGNIFICANT && worst.key !== best?.key) {
    const info = EXTRA_EXPLANATIONS[worst.key];
    sentences.push(
      `⚠️ Ponto de atenção: ${info.name} ${worst.change > 0 ? 'subiu' : 'caiu'} ${formatPct(worst.change)}, ${info.bad}. Já estamos acompanhando para otimizar.`,
    );
  }

  return sentences.join('\n\n');
}
