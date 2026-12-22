import { useState } from 'react';
import type { AnalyticsChartType, CustomAnalyticsTable } from '../types/medical';
import { CHART_PALETTE, getAxisLabel, getMetricShortLabel } from '../utils/customAnalytics';

interface CustomAnalyticsChartProps {
  table: CustomAnalyticsTable;
  chartType: AnalyticsChartType;
  onChangeChartType: (t: AnalyticsChartType) => void;
  onClickRow?: (rowKey: string) => void;
}

function formatVal(val: number, metric: CustomAnalyticsTable['metric']): string {
  if (metric === 'row_pct' || metric === 'col_pct') return `${val}%`;
  return val.toLocaleString();
}

export function CustomAnalyticsChart({
  table,
  chartType,
  onChangeChartType,
  onClickRow,
}: CustomAnalyticsChartProps) {
  const [hoverInfo, setHoverInfo] = useState<{
    rowLabel: string;
    colLabel?: string;
    valueText: string;
    subText?: string;
    color: string;
  } | null>(null);

  const isSingle = table.mode === 'single';
  const effectiveChart: AnalyticsChartType = isSingle
    ? chartType === 'donut'
      ? 'donut'
      : 'bar'
    : chartType === 'stacked100' || chartType === 'grouped' || chartType === 'stacked'
      ? chartType
      : 'stacked';

  const unit =
    table.metric === 'total_beds'
      ? '床'
      : table.metric === 'row_pct' || table.metric === 'col_pct'
        ? '%'
        : table.metric === 'per_100k_ward'
          ? '/10万'
          : '件';

  const chartButtons: { id: AnalyticsChartType; label: string }[] = isSingle
    ? [
        { id: 'bar', label: '横棒ランキング' },
        { id: 'donut', label: 'ドーナツ構成比' },
      ]
    : [
        { id: 'stacked', label: '積み上げ棒' },
        { id: 'stacked100', label: '100%構成比' },
        { id: 'grouped', label: 'グループ比較' },
      ];

  // Limit extremely long charts to top 25 rows for crisp readability
  const chartRows = table.rows.slice(0, 25);
  const truncatedNote =
    table.rows.length > 25 ? `※グラフは上位25行を表示（全${table.rows.length}行）` : null;

  return (
    <div className="space-y-3">
      {/* Chart Type Switcher + Hover Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500 mr-1">グラフ形式:</span>
          {chartButtons.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onChangeChartType(b.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                effectiveChart === b.id
                  ? 'bg-blue-700 text-white shadow-2xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="text-[11px] min-h-[20px] flex items-center gap-2">
          {hoverInfo ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 text-white font-bold">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hoverInfo.color }} />
              <span>
                {hoverInfo.rowLabel}
                {hoverInfo.colLabel ? ` × ${hoverInfo.colLabel}` : ''}: {hoverInfo.valueText}
              </span>
              {hoverInfo.subText && <span className="text-slate-300 font-normal">({hoverInfo.subText})</span>}
            </span>
          ) : (
            <span className="text-slate-400">棒・項目にマウスを合わせると詳細数値を表示</span>
          )}
        </div>
      </div>

      {/* Legend for Crosstab */}
      {!isSingle && table.cols.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-[11px]">
          <span className="font-bold text-slate-500">{getAxisLabel(table.colAxis)}:</span>
          {table.cols.map((c, idx) => (
            <span key={c.key} className="inline-flex items-center gap-1 text-slate-700 font-semibold">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
              />
              <span>{c.label}</span>
              <span className="text-slate-400 tabular-nums">({formatVal(c.colTotal, table.metric)})</span>
            </span>
          ))}
        </div>
      )}

      {/* ==================== 1D BAR CHART ==================== */}
      {isSingle && effectiveChart === 'bar' && (
        <div className="space-y-2 pt-1">
          {(() => {
            const maxVal = Math.max(1, ...chartRows.map((r) => r.rowTotal));
            return chartRows.map((r, idx) => {
              const color = CHART_PALETTE[idx % CHART_PALETTE.length];
              const pctW = Math.max(1.5, (r.rowTotal / maxVal) * 100);
              return (
                <div
                  key={r.key}
                  onMouseEnter={() =>
                    setHoverInfo({
                      rowLabel: r.label,
                      valueText: `${formatVal(r.rowTotal, table.metric)}${unit}`,
                      subText: table.isRowMulti
                        ? `実施設保有率 ${r.rowPctOfUnique}% ／ 延べ比 ${r.rowPctOfSum}%`
                        : `構成比 ${r.rowPctOfUnique}%`,
                      color,
                    })
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                  className="flex items-center gap-2.5 text-xs group"
                >
                  <button
                    type="button"
                    onClick={() => onClickRow?.(r.key)}
                    className="w-32 sm:w-44 shrink-0 truncate font-bold text-slate-700 text-right group-hover:text-blue-700 cursor-pointer"
                    title={r.label}
                  >
                    <span className="text-[10px] text-slate-400 mr-1.5 tabular-nums">{idx + 1}.</span>
                    {r.label}
                  </button>
                  <div className="flex-1 h-7 bg-slate-100 rounded-lg overflow-hidden relative flex items-center">
                    <div
                      className="h-full rounded-lg transition-all duration-300 flex items-center justify-end pr-2"
                      style={{ width: `${pctW}%`, backgroundColor: color }}
                    >
                      {pctW >= 18 && (
                        <span className="text-[11px] font-extrabold text-white drop-shadow-xs tabular-nums whitespace-nowrap">
                          {formatVal(r.rowTotal, table.metric)}
                          {unit}
                        </span>
                      )}
                    </div>
                    {pctW < 18 && (
                      <span className="ml-2 text-[11px] font-extrabold text-slate-700 tabular-nums whitespace-nowrap">
                        {formatVal(r.rowTotal, table.metric)}
                        {unit}
                      </span>
                    )}
                  </div>
                  <div className="w-24 sm:w-28 shrink-0 text-right tabular-nums text-[11px] font-bold text-slate-600">
                    {table.isRowMulti ? (
                      <span title="母集団施設のうちこの項目に該当する割合">保有 {r.rowPctOfUnique}%</span>
                    ) : (
                      <span>{r.rowPctOfUnique}%</span>
                    )}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* ==================== 1D DONUT CHART ==================== */}
      {isSingle && effectiveChart === 'donut' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center py-2">
          {(() => {
            const topItems = table.rows.slice(0, 10);
            const restSum = table.rows.slice(10).reduce((s, r) => s + r.rowTotal, 0);
            const slices = [
              ...topItems.map((r, i) => ({
                key: r.key,
                label: r.label,
                val: r.rowTotal,
                pct: r.rowPctOfSum,
                pctUnique: r.rowPctOfUnique,
                color: CHART_PALETTE[i % CHART_PALETTE.length],
              })),
              ...(restSum > 0
                ? [
                    {
                      key: '__other__',
                      label: `その他 (${table.rows.length - 10}項目)`,
                      val: restSum,
                      pct: table.grandCellSum > 0 ? Math.round((restSum / table.grandCellSum) * 1000) / 10 : 0,
                      pctUnique: 0,
                      color: '#cbd5e1',
                    },
                  ]
                : []),
            ];
            const totalVal = Math.max(1, slices.reduce((s, x) => s + x.val, 0));
            const radius = 84;
            const circumference = 2 * Math.PI * radius;
            let acc = 0;

            return (
              <>
                <div className="md:col-span-5 flex flex-col items-center justify-center">
                  <svg viewBox="0 0 240 240" className="w-56 h-56 sm:w-64 sm:h-64">
                    <circle cx="120" cy="120" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="36" />
                    {slices.map((sl) => {
                      const frac = sl.val / totalVal;
                      const dash = frac * circumference;
                      const offset = -acc * circumference;
                      acc += frac;
                      return (
                        <circle
                          key={sl.key}
                          cx="120"
                          cy="120"
                          r={radius}
                          fill="none"
                          stroke={sl.color}
                          strokeWidth="36"
                          strokeDasharray={`${dash} ${circumference}`}
                          strokeDashoffset={offset}
                          transform="rotate(-90 120 120)"
                          className="transition-opacity cursor-pointer hover:opacity-80"
                          onMouseEnter={() =>
                            setHoverInfo({
                              rowLabel: sl.label,
                              valueText: `${formatVal(sl.val, table.metric)}${unit}`,
                              subText: table.isRowMulti
                                ? `延べ比 ${sl.pct}% ／ 保有率 ${sl.pctUnique}%`
                                : `構成比 ${sl.pct}%`,
                              color: sl.color,
                            })
                          }
                          onMouseLeave={() => setHoverInfo(null)}
                        />
                      );
                    })}
                    <text x="120" y="108" textAnchor="middle" className="fill-slate-500 text-[11px] font-bold">
                      {table.isRowMulti ? '延べ合計' : getMetricShortLabel(table.metric) + '合計'}
                    </text>
                    <text x="120" y="132" textAnchor="middle" className="fill-slate-900 text-[20px] font-black">
                      {table.grandCellSum.toLocaleString()}
                    </text>
                    {table.isRowMulti && (
                      <text x="120" y="150" textAnchor="middle" className="fill-blue-700 text-[10px] font-bold">
                        実施設 {table.grandUniqueCount.toLocaleString()}件
                      </text>
                    )}
                  </svg>
                  {table.isRowMulti && (
                    <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 mt-1 text-center">
                      ※複数該当属性のため、円グラフは延べ構成比（合算={table.grandCellSum.toLocaleString()}）を表示
                    </p>
                  )}
                </div>

                <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {slices.map((sl) => (
                    <div
                      key={sl.key}
                      onMouseEnter={() =>
                        setHoverInfo({
                          rowLabel: sl.label,
                          valueText: `${formatVal(sl.val, table.metric)}${unit}`,
                          subText: `構成比 ${sl.pct}%`,
                          color: sl.color,
                        })
                      }
                      onMouseLeave={() => setHoverInfo(null)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-blue-300 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: sl.color }} />
                        <span className="font-bold text-slate-800 truncate">{sl.label}</span>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <span className="font-extrabold text-slate-900">{formatVal(sl.val, table.metric)}</span>
                        <span className="text-[11px] text-slate-500 ml-1.5">({sl.pct}%)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* ==================== 2D STACKED / 100% STACKED BAR ==================== */}
      {!isSingle && (effectiveChart === 'stacked' || effectiveChart === 'stacked100') && (
        <div className="space-y-2.5 pt-1">
          {(() => {
            const maxRowSum = Math.max(1, ...chartRows.map((r) => r.rowCellSum));
            return chartRows.map((r) => {
              const rowSum = r.rowCellSum;
              const barContainerPct =
                effectiveChart === 'stacked100' ? 100 : Math.max(2, (rowSum / maxRowSum) * 100);
              return (
                <div key={r.key} className="flex items-center gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => onClickRow?.(r.key)}
                    className="w-28 sm:w-40 shrink-0 truncate font-bold text-slate-700 text-right hover:text-blue-700 cursor-pointer"
                    title={r.label}
                  >
                    {r.label}
                  </button>
                  <div className="flex-1 h-7 bg-slate-100 rounded-lg overflow-hidden flex items-center">
                    <div
                      className="h-full flex overflow-hidden rounded-lg transition-all duration-300"
                      style={{ width: `${barContainerPct}%` }}
                    >
                      {table.cols.map((c, cIdx) => {
                        const rawVal = r.rawCells[c.key] ?? 0;
                        if (rawVal <= 0 || rowSum <= 0) return null;
                        const segPct = (rawVal / rowSum) * 100;
                        const color = CHART_PALETTE[cIdx % CHART_PALETTE.length];
                        const displayVal = r.cells[c.key] ?? 0;
                        return (
                          <div
                            key={c.key}
                            style={{ width: `${segPct}%`, backgroundColor: color }}
                            onMouseEnter={() =>
                              setHoverInfo({
                                rowLabel: r.label,
                                colLabel: c.label,
                                valueText: `${formatVal(displayVal, table.metric)}${unit}`,
                                subText: `行内 ${segPct.toFixed(1)}%`,
                                color,
                              })
                            }
                            onMouseLeave={() => setHoverInfo(null)}
                            className="h-full flex items-center justify-center border-r border-white/30 last:border-r-0 cursor-pointer hover:brightness-110 transition"
                          >
                            {segPct >= 10 && (
                              <span className="text-[10px] font-extrabold text-white drop-shadow-xs tabular-nums px-1 truncate">
                                {effectiveChart === 'stacked100'
                                  ? `${Math.round(segPct)}%`
                                  : formatVal(displayVal, table.metric)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="w-20 sm:w-28 shrink-0 text-right tabular-nums text-[11px] font-extrabold text-slate-800">
                    {table.isColMulti ? (
                      <span title={`延べ計 ${rowSum.toLocaleString()} ／ 実施設 ${r.rowRawCount.toLocaleString()}`}>
                        延{rowSum.toLocaleString()}
                        <span className="text-[10px] font-semibold text-slate-400 ml-1">(実{r.rowRawCount})</span>
                      </span>
                    ) : (
                      <span>
                        {rowSum.toLocaleString()}
                        {table.metric === 'total_beds' ? '床' : '件'}
                      </span>
                    )}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* ==================== 2D GROUPED BAR ==================== */}
      {!isSingle && effectiveChart === 'grouped' && (
        <div className="space-y-3 pt-1">
          {(() => {
            const visibleCols = table.cols.slice(0, 8);
            const maxCellVal = Math.max(
              1,
              ...chartRows.flatMap((r) => visibleCols.map((c) => r.cells[c.key] ?? 0))
            );
            return (
              <>
                {table.cols.length > 8 && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                    ※グループ比較棒グラフは先頭8列を表示しています。比較したい項目を「横軸の項目選択」で絞り込むと見やすくなります。
                  </p>
                )}
                {chartRows.slice(0, 15).map((r) => (
                  <div key={r.key} className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => onClickRow?.(r.key)}
                        className="font-extrabold text-slate-800 hover:text-blue-700 cursor-pointer"
                      >
                        {r.label}
                      </button>
                      <span className="text-[11px] text-slate-500 tabular-nums font-bold">
                        {table.isColMulti
                          ? `延べ ${r.rowCellSum.toLocaleString()} ／ 実施設 ${r.rowRawCount.toLocaleString()}`
                          : `合計 ${r.rowCellSum.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {visibleCols.map((c, cIdx) => {
                        const val = r.cells[c.key] ?? 0;
                        const color = CHART_PALETTE[cIdx % CHART_PALETTE.length];
                        const pctW = val > 0 ? Math.max(1.5, (val / maxCellVal) * 100) : 0;
                        return (
                          <div
                            key={c.key}
                            onMouseEnter={() =>
                              setHoverInfo({
                                rowLabel: r.label,
                                colLabel: c.label,
                                valueText: `${formatVal(val, table.metric)}${unit}`,
                                color,
                              })
                            }
                            onMouseLeave={() => setHoverInfo(null)}
                            className="flex items-center gap-2 text-[11px]"
                          >
                            <span className="w-24 sm:w-28 shrink-0 truncate text-right text-slate-600 font-semibold">
                              {c.label}
                            </span>
                            <div className="flex-1 h-4 bg-white border border-slate-200/70 rounded overflow-hidden">
                              {pctW > 0 && (
                                <div
                                  className="h-full rounded transition-all duration-300"
                                  style={{ width: `${pctW}%`, backgroundColor: color }}
                                />
                              )}
                            </div>
                            <span className="w-14 shrink-0 text-right tabular-nums font-bold text-slate-800">
                              {formatVal(val, table.metric)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </>
            );
          })()}
        </div>
      )}

      {truncatedNote && <p className="text-[11px] text-slate-400 text-right">{truncatedNote}</p>}
    </div>
  );
}
