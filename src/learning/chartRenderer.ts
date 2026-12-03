import type { LearningChart, PlotSeries } from '../content/training/charts';

const NS = 'http://www.w3.org/2000/svg';
const GREEN = '#c8d6a3';
const AMBER = '#e4b878';

function add(
  parent: Element,
  tag: string,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

/** All charts use their own numeric scales; the lesson never substitutes an image. */
export function renderLearningChart(chart: LearningChart, focus = 'all'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 640 310');
  svg.setAttribute('role', 'img');
  svg.classList.add('learning-chart');
  svg.dataset.chart = chart.kind;
  svg.dataset.focus = focus;
  if ('series' in chart) drawPlot(svg, chart, focus);
  else if ('rows' in chart) drawMatrix(svg, chart, focus);
  else if (chart.kind === 'box') drawBox(svg, chart);
  else drawImportance(svg, chart);
  return svg;
}

function drawPlot(
  svg: SVGSVGElement,
  chart: Extract<LearningChart, { series: readonly PlotSeries[] }>,
  focus: string,
): void {
  const left = 65,
    top = 54,
    width = 510,
    height = 178,
    bottom = top + height;
  const x = (value: number) => left + (value / chart.xMax) * width;
  const y = (value: number) => bottom - ((value - chart.yMin) / (chart.yMax - chart.yMin)) * height;
  const format = (value: number) =>
    chart.percent ? `${Math.round(value * 100)}%` : String(Math.round(value));
  for (let i = 0; i <= 4; i++) {
    const yy = chart.yMin + ((chart.yMax - chart.yMin) * i) / 4;
    add(svg, 'line', { x1: left, y1: y(yy), x2: left + width, y2: y(yy), class: 'chart-grid' });
    add(svg, 'text', { x: left - 10, y: y(yy) + 5, 'text-anchor': 'end' }, format(yy));
    const xx = (chart.xMax * i) / 4;
    add(
      svg,
      'text',
      { x: x(xx), y: bottom + 25, 'text-anchor': 'middle' },
      chart.percent ? format(xx) : String(xx),
    );
  }
  add(svg, 'text', { x: left, y: 24, class: 'chart-axis-title' }, chart.yLabel);
  add(
    svg,
    'text',
    { x: left + width / 2, y: 292, 'text-anchor': 'middle', class: 'chart-axis-title' },
    chart.xLabel,
  );
  if (chart.reference) {
    const diagonal = chart.reference === 'diagonal';
    const level = chart.reference === 'prevalence' ? chart.prevalence! : 0;
    add(svg, 'line', {
      x1: left,
      y1: diagonal ? y(0) : y(level),
      x2: left + width,
      y2: diagonal ? y(1) : y(level),
      stroke: AMBER,
      'stroke-dasharray': '7 6',
      'stroke-width': 1.4,
      opacity: 0.75,
      'data-reference': chart.reference,
    });
  }
  for (const series of chart.series) {
    const color = series.amber ? AMBER : GREEN;
    const group = add(svg, 'g', {
      'data-series': series.id,
      opacity: focus === 'all' || focus === series.id ? 1 : 0.3,
    });
    if (!series.dotsOnly)
      add(group, 'polyline', {
        points: series.points.map(([a, b]) => `${x(a)},${y(b)}`).join(' '),
        fill: 'none',
        stroke: color,
        'stroke-width': 2.5,
        'stroke-dasharray': series.dashed ? '7 5' : 'none',
      });
    series.points.forEach(([a, b], index) => {
      add(group, 'circle', {
        cx: x(a),
        cy: y(b),
        r: series.dotsOnly ? 5 : 3.5,
        fill: color,
        stroke: '#1c3025',
        'stroke-width': 1,
        'data-x': a,
        'data-y': b,
      });
      if (
        index === series.points.length - 1 &&
        (chart.kind === 'learning-curve' || chart.kind === 'residual')
      ) {
        add(
          group,
          'text',
          { x: x(a) - 8, y: y(b) - 10, 'text-anchor': 'end', fill: color },
          `${b}${chart.kind === 'learning-curve' ? '%' : ' L'}`,
        );
      }
    });
  }
  const reference =
    chart.reference === 'diagonal'
      ? chart.kind === 'roc'
        ? 'Dashed diagonal: random ranking.'
        : 'Dashed diagonal: perfect calibration.'
      : chart.reference === 'zero'
        ? 'Dashed line: zero error.'
        : chart.reference === 'prevalence'
          ? 'Dashed line: 10% positive prevalence.'
          : '';
  svg.setAttribute(
    'aria-label',
    `${chart.yLabel} against ${chart.xLabel}. ${reference} ${chart.series.map((s) => `${s.label}: ${s.points.map((p) => p.join(', ')).join('; ')}.`).join(' ')}`,
  );
}

function drawMatrix(
  svg: SVGSVGElement,
  chart: Extract<LearningChart, { rows: readonly string[] }>,
  focus: string,
): void {
  const n = chart.rows.length,
    left = 180,
    top = 73,
    width = 330,
    height = 168;
  const cellW = width / n,
    cellH = height / n;
  add(
    svg,
    'text',
    { x: left + width / 2, y: 20, 'text-anchor': 'middle', class: 'chart-axis-title' },
    chart.kind === 'confusion' ? 'PREDICTED CONDITION' : 'MEASUREMENT',
  );
  add(
    svg,
    'text',
    { x: 18, y: 46, class: 'chart-axis-title' },
    chart.kind === 'confusion' ? 'ACTUAL' : 'MEASURE',
  );
  chart.columns.forEach((label, i) =>
    add(svg, 'text', { x: left + (i + 0.5) * cellW, y: 55, 'text-anchor': 'middle' }, label),
  );
  chart.rows.forEach((label, r) => {
    add(svg, 'text', { x: left - 15, y: top + (r + 0.5) * cellH + 5, 'text-anchor': 'end' }, label);
    chart.values[r]!.forEach((value, c) => {
      const missed = chart.kind === 'confusion' && r === 1 && c === 0;
      const group = add(svg, 'g', {
        'data-cell': `${r}-${c}`,
        'aria-label': `${label}, ${chart.columns[c]}: ${value}`,
      });
      const strength =
        chart.kind === 'confusion' ? 0.12 + (value / 100) * 0.6 : 0.12 + Math.abs(value) * 0.55;
      add(group, 'rect', {
        x: left + c * cellW,
        y: top + r * cellH,
        width: cellW - 3,
        height: cellH - 3,
        fill: missed && focus === 'missed' ? AMBER : value < 0 ? '#79a5ac' : GREEN,
        'fill-opacity': missed && focus === 'missed' ? 0.55 : strength,
        stroke: GREEN,
        'stroke-opacity': 0.4,
      });
      add(
        group,
        'text',
        {
          x: left + (c + 0.5) * cellW,
          y: top + (r + 0.5) * cellH + 7,
          'text-anchor': 'middle',
          class: 'matrix-value',
        },
        chart.kind === 'confusion' ? String(value) : `${value > 0 ? '+' : ''}${value.toFixed(2)}`,
      );
    });
  });
  add(
    svg,
    'text',
    { x: 320, y: 283, 'text-anchor': 'middle', class: 'chart-axis-title' },
    chart.kind === 'confusion'
      ? 'Diagonal = correct · off-diagonal = mistakes'
      : '−1 opposite · 0 no linear association · +1 together',
  );
  svg.setAttribute(
    'aria-label',
    `${chart.kind === 'confusion' ? 'Rows are actual; columns are predicted.' : 'Pearson correlation matrix.'} ${chart.rows.flatMap((row, r) => chart.columns.map((col, c) => `${row} and ${col}: ${chart.values[r]![c]}`)).join('; ')}`,
  );
}

function drawBox(svg: SVGSVGElement, chart: Extract<LearningChart, { kind: 'box' }>): void {
  const left = 105,
    width = 470,
    x = (v: number) => left + (v / 80) * width;
  for (let tick = 0; tick <= 80; tick += 20) {
    add(svg, 'line', { x1: x(tick), x2: x(tick), y1: 40, y2: 230, class: 'chart-grid' });
    add(svg, 'text', { x: x(tick), y: 255, 'text-anchor': 'middle' }, String(tick));
  }
  chart.groups.forEach((g, i) => {
    const cy = 95 + i * 90;
    add(svg, 'text', { x: left - 17, y: cy + 5, 'text-anchor': 'end' }, g.label);
    add(svg, 'line', {
      x1: x(g.low),
      x2: x(g.high),
      y1: cy,
      y2: cy,
      stroke: GREEN,
      'stroke-width': 2,
    });
    for (const v of [g.low, g.high])
      add(svg, 'line', {
        x1: x(v),
        x2: x(v),
        y1: cy - 13,
        y2: cy + 13,
        stroke: GREEN,
        'stroke-width': 2,
      });
    add(svg, 'rect', {
      x: x(g.q1),
      y: cy - 23,
      width: x(g.q3) - x(g.q1),
      height: 46,
      fill: '#bace9c38',
      stroke: GREEN,
      'stroke-width': 2,
    });
    add(svg, 'line', {
      x1: x(g.median),
      x2: x(g.median),
      y1: cy - 23,
      y2: cy + 23,
      stroke: AMBER,
      'stroke-width': 3,
      'data-median': g.median,
    });
    add(
      svg,
      'text',
      { x: x(g.median), y: cy - 33, 'text-anchor': 'middle', class: 'chart-callout' },
      `Median ${g.median}`,
    );
    for (const v of g.outliers) {
      add(svg, 'circle', { cx: x(v), cy, r: 5, fill: AMBER, 'data-outlier': v });
      add(svg, 'text', { x: x(v), y: cy - 16, 'text-anchor': 'middle' }, String(v));
    }
  });
  add(
    svg,
    'text',
    { x: 340, y: 292, 'text-anchor': 'middle', class: 'chart-axis-title' },
    'Repair time (minutes)',
  );
  svg.setAttribute(
    'aria-label',
    chart.groups
      .map(
        (g) =>
          `${g.label}: lower whisker ${g.low}, first quartile ${g.q1}, median ${g.median}, third quartile ${g.q3}, upper whisker ${g.high}, outliers ${g.outliers.join(', ') || 'none'}.`,
      )
      .join(' '),
  );
}

function drawImportance(
  svg: SVGSVGElement,
  chart: Extract<LearningChart, { kind: 'importance' }>,
): void {
  const left = 175,
    width = 380,
    x = (v: number) => left + (v / 15) * width;
  for (let t = 0; t <= 15; t += 5) {
    add(svg, 'line', { x1: x(t), x2: x(t), y1: 32, y2: 240, class: 'chart-grid' });
    add(svg, 'text', { x: x(t), y: 265, 'text-anchor': 'middle' }, String(t));
  }
  chart.features.forEach((f, i) => {
    const cy = 58 + i * 48;
    add(svg, 'text', { x: left - 15, y: cy + 5, 'text-anchor': 'end' }, f.label);
    add(svg, 'rect', {
      x: left,
      y: cy - 13,
      width: x(f.value) - left,
      height: 26,
      fill: '#bace9c40',
      stroke: GREEN,
    });
    add(svg, 'text', { x: x(f.value) + 10, y: cy + 5, class: 'chart-callout' }, `+${f.value}`);
  });
  add(
    svg,
    'text',
    { x: 345, y: 299, 'text-anchor': 'middle', class: 'chart-axis-title' },
    'Increase in error (percentage points)',
  );
  svg.setAttribute(
    'aria-label',
    `Permutation importance. ${chart.features.map((f) => `${f.label}: ${f.value} percentage-point error increase`).join('; ')}.`,
  );
}

export function chartLegend(chart: LearningChart): string {
  if ('series' in chart)
    return (
      chart.series.map((s) => `${s.amber ? 'Amber' : 'Green'}: ${s.label}`).join(' · ') +
      (chart.reference
        ? ` · Dashed amber: ${chart.reference === 'zero' ? 'zero residual' : chart.reference === 'prevalence' ? '10% prevalence' : chart.kind === 'roc' ? 'random ranking' : 'perfect calibration'}`
        : '')
    );
  if (chart.kind === 'box') return 'Amber mark: median · box: middle 50% · separate dot: outlier';
  if (chart.kind === 'correlation')
    return 'Cell number: Pearson correlation · green: positive · blue: negative';
  if (chart.kind === 'confusion')
    return 'Cell number: scan count · actual rows / predicted columns';
  return 'Longer bar: larger loss of validation performance after shuffling';
}
