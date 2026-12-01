'use client';

import { useApp } from '@/context/AppProvider';
import PageHeader from '@/components/layout/PageHeader';
import { KpiCard } from '@/components/ui/Card';
import RankedBars from '@/components/ui/RankedBars';
import { f$, f0, toAed, rowEur, sumEur, shortMonth, startedMonths, dashboardMonths } from '@/lib/utils';
import { monthLabel } from '@/lib/labels';
import BalanceCard from '@/components/BalanceCard';
import HealthCard from '@/components/HealthCard';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { chartTheme, chartTooltipStyle } from '@/lib/chartTheme';
import { Fragment, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, PieChart as PieIcon } from 'lucide-react';
import { useIsMobile } from '@/lib/useIsMobile';
import { MCard, MDivider, MEmpty, MLabel, MPill, MRow, MSeg } from '@/components/mobile/ui';
import { buildMonthRecap, sortRecap, nextRecapSort, recapTotals, RECAP_COLS, RECAP_DEFAULT_SORT, RecapSort } from '@/lib/monthRecap';


export default function DashboardPage() {
  const { state, dashCur, setDashCur, activeSpace, theme } = useApp();
  const isMobile = useIsMobile();
  const [allBars, setAllBars] = useState(false);
  const [recapSort, setRecapSort] = useState<RecapSort>(RECAP_DEFAULT_SORT);
  const [allRecap, setAllRecap] = useState(false);
  const ct = chartTheme(theme);
  // Mois pas encore commencés (simulations créées à l'avance) exclus de TOUT le Dashboard :
  // totaux, moyennes (« Répartition moyenne » divisait par le nb total de mois), graphes.
  // Le mois en cours aussi, tant que son solde de fin n'est pas saisi (cf. dashboardMonths) :
  // partiel, il tirait les courbes vers zéro et diluait les moyennes dès le 1er.
  const ms = dashboardMonths(state.months);
  const pending = startedMonths(state.months).filter(m => !ms.includes(m));
  const pendingNames = pending.map(m => monthLabel(m)).join(', ');
  const pendingNote = pendingNames ? `${pendingNames} apparaîtra une fois son solde de fin saisi` : '';

  if (ms.length === 0 && isMobile === true) {
    return <MEmpty icon={<PieIcon size={26} />} title="Pas encore de statistiques" text={pendingNote ? `${pendingNote} dans le tracker, ou à la fin du mois.` : 'Elles apparaissent dès qu’un mois a commencé dans le tracker.'} />;
  }
  if (ms.length === 0) {
    return (
      <div>
        <PageHeader breadcrumb={[{ label: activeSpace.name }, { label: 'Dashboard', current: true }]} title="Dashboard" subtitle="Vue d'ensemble" />
        <div className="bg-bg-3 border border-border rounded-md p-6 text-center text-t-3 text-sm">{pendingNote ? `${pendingNote} dans le tracker, ou à la fin du mois.` : 'Aucune donnée'}</div>
      </div>
    );
  }

  const totalSpent = ms.reduce((s, m) => s + sumEur(m, state.postes, m.extraActual), 0);
  // Moyenne sur les mois qui ont du réel (ignore les mois de prévision vides)
  const activeMonthsCount = ms.filter(m => sumEur(m, state.postes, m.extraActual) > 0).length || ms.length;
  const avg = totalSpent / activeMonthsCount;
  const dcFmt = (v: number, rate: number) => dashCur === 'EUR' ? `${f$(v)} €` : `${f0(toAed(v, rate))} AED`;
  // Valeurs des barres : déjà converties dans la devise active → on formate seulement
  const barFmt = (v: number) => dashCur === 'EUR' ? `${f$(v)} €` : `${f0(v)} AED`;
  const avgRate = ms.reduce((s, m) => s + m.rate, 0) / ms.length;

  // Récap mois par mois (lib/monthRecap.ts) : dépenses réelles et revenus du tracker
  // (m.earn pour un mois legacy, sinon entrées confirmées), delta, taux d'épargne.
  // N'inclut QUE les mois qui ont du réel — les mois de prévision (budget seul) ne
  // polluent ni le tableau ni la courbe, qui en est dérivée (mêmes valeurs, par construction).
  const recap = buildMonthRecap(ms, state.postes, state.revenus?.months, dashCur, state.rate);
  const recapSorted = sortRecap(recap, recapSort);
  const recapTot = recapTotals(recap);
  const evoData = recap.map(r => ({ name: shortMonth(r.id), Dépenses: r.depenses, Revenus: r.revenus }));
  const signed = (v: number, fmt: (n: number) => string) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`;
  const pctFmt = (r: number | null) => {
    if (r == null) return '—';
    const p = Math.round(r * 100);
    return p === 0 ? '0 %' : `${p < 0 ? '−' : ''}${Math.abs(p)} %`;
  };

  // Solde data — if soldeEnd is 0, carry forward previous month's soldeEnd
  const soldeMonths = ms.filter(m => m.soldeStart > 0 || m.soldeEnd > 0);
  const soldeData = soldeMonths.map((m, i) => {
    const prevEnd = i > 0 ? soldeMonths[i - 1].soldeEnd || 0 : 0;
    const debut = m.soldeStart > 0 ? m.soldeStart : prevEnd;
    const fin = m.soldeEnd > 0 ? m.soldeEnd : prevEnd;
    return { name: shortMonth(m.id), Début: debut, Fin: fin };
  });
  const soldeAllVals = soldeData.flatMap(d => [d.Début, d.Fin]).filter(v => v > 0);
  const soldeMin = soldeAllVals.length > 0 ? Math.floor(Math.min(...soldeAllVals) * 0.95 / 5000) * 5000 : 0;
  const soldeMax = soldeAllVals.length > 0 ? Math.ceil(Math.max(...soldeAllVals) * 1.05 / 5000) * 5000 : 100000;

  // Postes ponctuels (extras, ajoutés pour un seul mois) : pas d'objet partagé entre
  // mois comme pour state.postes, donc le regroupement se fait via une table à part
  // (state.extraGroups, éditable dans Réglages) plutôt qu'un champ sur l'extra lui-même.
  const extraKey = (name: string) => state.extraGroups?.[name] || name;

  // Avg expense pie
  // Regroupe par p.group / extraGroups quand défini (ex: CHARGES SG + CHARGES REVO +
  // CHARGES FRANCE, désactivés/renommés dans le temps mais comptés comme une seule
  // catégorie ; ou "AUTRE"/"AUTRES") — sinon groupé sous son propre nom, comportement
  // inchangé.
  const avgExp: Record<string, number> = {};
  ms.forEach(m => {
    state.postes.forEach((p, i) => {
      const key = p.group || p.name;
      const v = rowEur(m.actual[i] || { aed: 0, eur: null }, m.rate);
      avgExp[key] = (avgExp[key] || 0) + (dashCur === 'EUR' ? v : toAed(v, m.rate));
    });
    (m.extraActual || []).forEach(r => {
      const key = extraKey(r.name);
      const v = r.eur > 0 ? r.eur : rowEur({ aed: r.aed, eur: 0 }, m.rate);
      avgExp[key] = (avgExp[key] || 0) + (dashCur === 'EUR' ? v : toAed(v, m.rate));
    });
  });
  const pieData = Object.entries(avgExp).filter(([, v]) => v > 10).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value: value / ms.length }));

  // Total par poste (même regroupement que ci-dessus)
  const posteTotals: Record<string, number> = {};
  ms.forEach(m => {
    state.postes.forEach((p, i) => {
      const key = p.group || p.name;
      const v = rowEur(m.actual[i] || { aed: 0, eur: null }, m.rate);
      posteTotals[key] = (posteTotals[key] || 0) + (dashCur === 'EUR' ? v : toAed(v, m.rate));
    });
    (m.extraActual || []).forEach(r => {
      const key = extraKey(r.name);
      const v = r.eur > 0 ? r.eur : rowEur({ aed: r.aed, eur: 0 }, m.rate);
      posteTotals[key] = (posteTotals[key] || 0) + (dashCur === 'EUR' ? v : toAed(v, m.rate));
    });
  });
  const totalPieData = Object.entries(posteTotals).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value }));

  const tooltipStyle = chartTooltipStyle(theme);

  // ─── UI mobile (« Stats ») : mêmes calculs, rendu en cartes fines ───
  if (isMobile === true) {
    const cur = activeSpace?.localCurrency || 'AED';
    const legend = (items: [string, string][]) => (
      <div className="flex gap-4 px-3 pb-2 pt-1">
        {items.map(([label, color]) => (
          <span key={label} className="flex items-center gap-1.5 text-[12px] text-t-3"><span className="w-2 h-2 rounded-full" style={{ background: color }} />{label}</span>
        ))}
      </div>
    );
    // Récap : montants arrondis, et l'unité seulement sur le delta — sinon la ligne
    // « Dép. · Rev. » est tronquée à 320 px (surtout en devise locale)
    const mFmt = (v: number) => `${f0(v)} ${dashCur === 'EUR' ? '€' : cur}`;
    const bars = (data: { name: string; value: number }[]) => (allBars ? data : data.slice(0, 8));
    const more = (n: number) => (n > 8 ? <button type="button" onClick={() => setAllBars(v => !v)} className="text-[13px] text-t-1 font-medium h-10 -my-1.5 px-2 -mr-2">{allBars ? 'Réduire' : 'Tout voir'}</button> : undefined);
    return (
      <div className="-mx-1">
        <div className="flex flex-col items-center pt-3 pb-6">
          <span className="text-[13px] text-t-3">Total dépensé sur {ms.length} mois</span>
          <span className="flex items-baseline gap-1.5 mt-1">
            <span className="text-[36px] leading-none hero-num mono-value text-t-1">{dashCur === 'EUR' ? f$(totalSpent) : f0(toAed(totalSpent, avgRate))}</span>
            <span className="text-[16px] text-t-3 font-medium">{dashCur === 'EUR' ? '€' : cur}</span>
          </span>
          <span className="text-[13px] text-t-3 mt-1.5 mono-value m-sub">{dcFmt(avg, avgRate).replace(' AED', ` ${cur}`)} par mois en moyenne</span>
          {pendingNames && <span className="text-[13px] text-t-3 mt-1 text-center">{pendingNames} : en attente du solde de fin</span>}
          <MSeg surface="page" className="mt-3.5" value={dashCur} options={[['EUR', 'EUR'], ['AED', cur]] as const} onChange={setDashCur} />
        </div>

        <HealthCard dashCur={dashCur} />
        <BalanceCard />

        <MLabel>Dépenses et revenus par mois</MLabel>
        <MCard className="mb-4 pt-3">
          <div className="px-1" style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={evoData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fill: ct.tick, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tick={{ fill: ct.tick, fontSize: 10 }} width={34} axisLine={false} tickLine={false} tickFormatter={v => (Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : String(v))} />
                <Tooltip contentStyle={tooltipStyle} formatter={v => barFmt(Number(v)).replace(' AED', ` ${cur}`)} />
                <Line type="monotone" dataKey="Dépenses" stroke="#ef4444" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="Revenus" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {legend([['Dépenses', '#ef4444'], ['Revenus', '#10b981']])}
        </MCard>

        {/* Récap mois par mois : une pastille par indicateur, 2e appui = sens inverse */}
        {recap.length > 0 && (
          <>
            <MLabel right={recap.length > 6 ? <button type="button" onClick={() => setAllRecap(v => !v)} className="text-[13px] text-t-1 font-medium h-10 -my-1.5 px-2 -mr-2">{allRecap ? 'Réduire' : 'Tout voir'}</button> : undefined}>Récap par mois</MLabel>
            <div className="flex gap-2 overflow-x-auto m-noscroll pb-2.5">
              {RECAP_COLS.map(c => {
                const on = recapSort.key === c.key;
                return (
                  <MPill key={c.key} active={on} onClick={() => setRecapSort(s => nextRecapSort(s, c.key))}>
                    {c.short}
                    {on && (recapSort.dir === 'desc' ? <ArrowDown size={14} aria-label="décroissant" /> : <ArrowUp size={14} aria-label="croissant" />)}
                  </MPill>
                );
              })}
            </div>
            <MCard className="mb-4">
              {(allRecap ? recapSorted : recapSorted.slice(0, 6)).map((r, i) => (
                <Fragment key={r.id}>
                  {i > 0 && <MDivider />}
                  <MRow
                    title={r.label}
                    sub={<>Dép. <span className="mono-value">{f0(r.depenses)}</span> · Rev. <span className="mono-value">{f0(r.revenus)}</span></>}
                    right={<span className={`mono-value ${r.delta >= 0 ? 'text-accent' : 'text-danger'}`}>{signed(r.delta, mFmt)}</span>}
                    rightSub={r.rate == null ? undefined : `${pctFmt(r.rate)} d’épargne`}
                  />
                </Fragment>
              ))}
              <MDivider />
              <MRow
                title={`Total · ${recapTot.count} mois`}
                sub={<>Dép. <span className="mono-value">{f0(recapTot.depenses)}</span> · Rev. <span className="mono-value">{f0(recapTot.revenus)}</span></>}
                right={<span className={`mono-value ${recapTot.delta >= 0 ? 'text-accent' : 'text-danger'}`}>{signed(recapTot.delta, mFmt)}</span>}
                rightSub={recapTot.rate == null ? undefined : `${pctFmt(recapTot.rate)} d’épargne`}
              />
            </MCard>
          </>
        )}

        {soldeData.length > 0 && (
          <>
            <MLabel>Solde saisi en début et fin de mois ({cur})</MLabel>
            <MCard className="mb-4 pt-3">
              <div className="px-1" style={{ height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={soldeData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fill: ct.tick, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis domain={[soldeMin, soldeMax]} allowDataOverflow tick={{ fill: ct.tick, fontSize: 10 }} width={34} axisLine={false} tickLine={false} tickFormatter={v => `${Math.round(Number(v) / 1000)}k`} />
                    <Tooltip contentStyle={tooltipStyle} formatter={v => `${f0(Number(v))} ${cur}`} />
                    <Line type="monotone" dataKey="Début" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Fin" stroke="#06b6d4" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {legend([['Début', '#3b82f6'], ['Fin', '#06b6d4']])}
            </MCard>
          </>
        )}

        <MLabel right={more(pieData.length)}>Moyenne par mois, par poste</MLabel>
        <MCard className="mb-4 px-4 py-3"><RankedBars data={bars(pieData)} fmt={v => barFmt(v).replace(' AED', ` ${cur}`)} /></MCard>

        <MLabel right={more(totalPieData.length)}>Total par poste, sur {ms.length} mois</MLabel>
        <MCard className="mb-2 px-4 py-3"><RankedBars data={bars(totalPieData)} fmt={v => barFmt(v).replace(' AED', ` ${cur}`)} /></MCard>
      </div>
    );
  }

  return (
    <div>
      <PageHeader breadcrumb={[{ label: activeSpace.name }, { label: 'Dashboard', current: true }]} title="Dashboard" subtitle={pendingNote ? `Vue d'ensemble · ${pendingNote}` : "Vue d'ensemble"}>
        <div className="flex bg-bg-2 rounded-lg p-0.5 border border-border gap-0.5">
          {(['EUR', 'AED'] as const).map(c => (
            <button key={c} onClick={() => setDashCur(c)} className={`px-3.5 py-1 font-mono text-[11px] font-semibold rounded-md transition-all cursor-pointer ${dashCur === c ? 'bg-bg-4 text-t-1 shadow-sm' : 'text-t-3'}`}>
              {c} {c === 'EUR' ? '€' : 'د.إ'}
            </button>
          ))}
        </div>
      </PageHeader>

      <div className="max-w-[400px] mb-6">
        <KpiCard label="Total dépensé" value={dcFmt(totalSpent, avgRate)} sub={`Moy: ${dcFmt(avg, avgRate)}/mois`} accentColor="#3b82f6" hero />
      </div>

      {/* Taux d'épargne, mois d'autonomie, année N vs N−1 */}
      <HealthCard dashCur={dashCur} />

      {/* Solde du compte jour par jour : courbe, plus haut / plus bas, solde à une date */}
      <BalanceCard />

      {/* Evo Chart */}
      <div className="bg-bg-3 border border-border rounded-md p-4 mb-3.5" style={{ height: 320 }}>
        <div className="text-[13px] font-semibold text-t-2 mb-4">Dépenses & Revenus</div>
        <ResponsiveContainer width="100%" height="85%">
          <LineChart data={evoData}>
            <CartesianGrid stroke={ct.grid} />
            <XAxis dataKey="name" tick={{ fill: ct.tick, fontSize: 11 }} />
            <YAxis tick={{ fill: ct.tick, fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="Dépenses" stroke="#ef4444" strokeWidth={2} dot={{ fill: '#ef4444', r: 4 }} />
            <Line type="monotone" dataKey="Revenus" stroke="#10b981" strokeWidth={2} dot={{ fill: '#10b981', r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Récap mois par mois — clic sur un en-tête = classement, 2e clic = sens inverse */}
      {recap.length > 0 && (
        <div className="bg-bg-3 border border-border rounded-md overflow-hidden mb-3.5">
          <div className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-3">
            <span className="text-[13px] font-semibold text-t-2">Récap par mois</span>
            <span className="text-[10px] text-t-4">{recap.length} mois · cliquer sur une colonne pour classer</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-bg-2">
                  {RECAP_COLS.map(c => {
                    const on = recapSort.key === c.key;
                    const Icon = !on ? ArrowUpDown : recapSort.dir === 'desc' ? ArrowDown : ArrowUp;
                    return (
                      <th key={c.key} aria-sort={on ? (recapSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`px-4 py-0 font-normal ${c.key === 'month' ? 'text-left' : 'text-right'}`}>
                        <button
                          type="button"
                          onClick={() => setRecapSort(s => nextRecapSort(s, c.key))}
                          className={`inline-flex items-center gap-1.5 py-2 text-[10px] uppercase tracking-[0.12em] font-semibold cursor-pointer transition-colors hover:text-t-1 ${on ? 'text-t-1' : 'text-t-3'}`}
                        >
                          {c.label}
                          <Icon size={11} className={on ? '' : 'opacity-50'} />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {recapSorted.map(r => (
                  <tr key={r.id} className="border-t border-border tr-hover transition-colors">
                    <td className="px-4 py-2.5 text-[13px] font-semibold tracking-tight">{r.label}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs mono-value">{barFmt(r.depenses)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs mono-value">{barFmt(r.revenus)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs mono-value ${r.delta >= 0 ? 'text-accent' : 'text-danger'}`}>{signed(r.delta, barFmt)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-t-2">{pctFmt(r.rate)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border-2 bg-bg-2">
                  <td className="px-4 py-2.5 text-[13px] font-semibold tracking-tight">Total</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs mono-value">{barFmt(recapTot.depenses)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs mono-value">{barFmt(recapTot.revenus)}</td>
                  <td className={`px-4 py-2.5 text-right font-mono text-xs mono-value ${recapTot.delta >= 0 ? 'text-accent' : 'text-danger'}`}>{signed(recapTot.delta, barFmt)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-t-2">{pctFmt(recapTot.rate)}</td>
                </tr>
                <tr className="border-t border-border bg-bg-2">
                  <td className="px-4 py-2.5 text-[13px] font-semibold tracking-tight text-t-2">Moyenne par mois</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs mono-value text-t-2">{barFmt(recapTot.depenses / recapTot.count)}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs mono-value text-t-2">{barFmt(recapTot.revenus / recapTot.count)}</td>
                  <td className={`px-4 py-2.5 text-right font-mono text-xs mono-value ${recapTot.delta >= 0 ? 'text-accent' : 'text-danger'}`}>{signed(recapTot.delta / recapTot.count, barFmt)}</td>
                  <td className="px-4 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Solde Chart */}
      {soldeData.length > 0 && (
        <div className="bg-bg-3 border border-border rounded-md p-4 mb-3.5" style={{ height: 320 }}>
          <div className="text-[13px] font-semibold text-t-2 mb-4">Solde Bancaire AED (MoM)</div>
          <ResponsiveContainer width="100%" height="85%">
            <LineChart data={soldeData}>
              <CartesianGrid stroke={ct.grid} />
              <XAxis dataKey="name" tick={{ fill: ct.tick, fontSize: 11 }} />
              <YAxis domain={[soldeMin, soldeMax]} allowDataOverflow tick={{ fill: ct.tick, fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${f0(Number(v))} AED`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="Début" stroke="#3b82f6" strokeWidth={2} dot={{ fill: '#3b82f6', r: 4 }} />
              <Line type="monotone" dataKey="Fin" stroke="#06b6d4" strokeWidth={2} dot={{ fill: '#06b6d4', r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Répartition par poste — barres horizontales triées (lisible au-delà de 7 postes) */}
      <div className="grid grid-cols-2 gap-3 mb-3.5 max-lg:grid-cols-1">
        <div className="bg-bg-3 border border-border rounded-md p-4">
          <div className="flex items-baseline justify-between gap-3 mb-4">
            <span className="text-[13px] font-semibold text-t-2">Répartition moyenne</span>
            <span className="text-[10px] text-t-4">par mois · {pieData.length} postes</span>
          </div>
          <RankedBars data={pieData} fmt={barFmt} />
        </div>
        <div className="bg-bg-3 border border-border rounded-md p-4">
          <div className="flex items-baseline justify-between gap-3 mb-4">
            <span className="text-[13px] font-semibold text-t-2">Total par poste</span>
            <span className="text-[10px] text-t-4">{ms.length} mois · {totalPieData.length} postes</span>
          </div>
          <RankedBars data={totalPieData} fmt={barFmt} />
        </div>
      </div>
    </div>
  );
}
