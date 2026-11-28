/**
 * 轻量 SVG 图表组件（V0.17.0）。
 *
 * 项目坚持零图表库依赖，这里用纯 SVG 手写六种图表：
 * 横向柱状图、环形图、折线图、面积图、散点图、雷达图。
 * 统一约定：
 * - 全部响应式：外层 SVG viewBox + width=100%，由容器决定实际尺寸；
 * - 悬停提示用 SVG 原生 <title>，不引入浮层状态；
 * - 配色走图表调色板 / 调用方传入，语义色来自设计令牌。
 */

export interface ChartDatum {
  label: string;
  value: number;
  color?: string;
}

/** 图表默认调色板：与项目色板一致，按序取用。 */
export const CHART_COLORS = [
  '#0f766e',
  '#2f6fd0',
  '#e9a23b',
  '#5a48c9',
  '#b84a62',
  '#3f7d4e',
  '#64748b',
] as const;

/** 把任意正值放大到「好看」的轴上限（1/2/2.5/5 × 10ⁿ），让刻度都是整数。 */
export function niceAxisMax(value: number, ticks = 4): number {
  if (!Number.isFinite(value) || value <= 0) return ticks;
  const rough = value / ticks;
  const power = 10 ** Math.floor(Math.log10(rough));
  const scaled = rough / power;
  const factor =
    scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return factor * power * ticks;
}

function formatValue(value: number): string {
  if (Number.isInteger(value)) return `${value}`;
  return `${Math.round(value * 10) / 10}`;
}

// ---------- 横向柱状图：适合按成员/角色的排名类数据 ----------

export function BarChart({
  data,
  unit = '',
  height = 28,
}: {
  data: ChartDatum[];
  /** 数值单位，仅用于提示文案 */
  unit?: string;
  /** 每行高度（像素） */
  height?: number;
}) {
  if (data.length === 0) {
    return <p className="chart-empty">暂无数据</p>;
  }
  const max = niceAxisMax(Math.max(...data.map((item) => item.value)));
  const barArea = 100 - 16; // 右侧留 16% 给数值
  return (
    <div className="chart-bar" role="img" aria-label="柱状图">
      {data.map((item, index) => {
        const width = item.value > 0 ? Math.max((item.value / max) * barArea, 0.5) : 0;
        const color = item.color ?? CHART_COLORS[index % CHART_COLORS.length];
        return (
          <div className="chart-bar-row" key={`${item.label}-${index}`} style={{ height }}>
            <span className="chart-bar-label" title={item.label}>
              {item.label}
            </span>
            <span className="chart-bar-track">
              <span
                className="chart-bar-fill"
                style={{ width: `${width}%`, backgroundColor: color }}
                title={`${item.label}：${formatValue(item.value)}${unit}`}
              />
            </span>
            <span className="chart-bar-value">{formatValue(item.value)}{unit}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- 环形图：构成占比 ----------

export function DonutChart({
  data,
  size = 168,
  thickness = 26,
  centerTitle = '',
  centerSubtitle = '',
}: {
  data: ChartDatum[];
  size?: number;
  thickness?: number;
  centerTitle?: string;
  centerSubtitle?: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return <p className="chart-empty">暂无数据</p>;
  }
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="chart-donut">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        style={{ width: '100%', maxWidth: size }}
        role="img"
        aria-label="环形图"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-sunken)"
          strokeWidth={thickness}
        />
        {data.map((item, index) => {
          const fraction = item.value / total;
          const dash = fraction * circumference;
          const circle = (
            <circle
              key={`${item.label}-${index}`}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={item.color ?? CHART_COLORS[index % CHART_COLORS.length]}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            >
              <title>{`${item.label}：${formatValue(item.value)}（${Math.round(fraction * 100)}%）`}</title>
            </circle>
          );
          offset += dash;
          return circle;
        })}
        <text
          x="50%"
          y="47%"
          textAnchor="middle"
          className="chart-donut-center-title"
        >
          {centerTitle}
        </text>
        <text x="50%" y="60%" textAnchor="middle" className="chart-donut-center-sub">
          {centerSubtitle}
        </text>
      </svg>
      <ul className="chart-legend">
        {data.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            <span
              className="chart-legend-dot"
              style={{ backgroundColor: item.color ?? CHART_COLORS[index % CHART_COLORS.length] }}
            />
            <span className="chart-legend-label">{item.label}</span>
            <span className="chart-legend-value">
              {formatValue(item.value)} · {Math.round((item.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- 折线 / 面积图：趋势 ----------

export interface LinePoint {
  label: string;
  value: number;
}

function buildLineGeometry(
  points: LinePoint[],
  width: number,
  height: number,
  padLeft: number,
  padBottom: number,
  padTop: number,
): { coords: Array<{ x: number; y: number }>; max: number } {
  const max = niceAxisMax(Math.max(...points.map((point) => point.value), 0));
  const innerW = width - padLeft - 8;
  const innerH = height - padTop - padBottom;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const coords = points.map((point, index) => ({
    x: padLeft + step * index,
    y: padTop + innerH - (Math.max(point.value, 0) / max) * innerH,
  }));
  return { coords, max };
}

export function LineChart({
  points,
  unit = '',
  height = 220,
  area = false,
  color = CHART_COLORS[0],
}: {
  points: LinePoint[];
  unit?: string;
  height?: number;
  /** true 时渲染为面积图 */
  area?: boolean;
  color?: string;
}) {
  if (points.length === 0) {
    return <p className="chart-empty">暂无数据</p>;
  }
  const width = 560;
  const padLeft = 44;
  const padBottom = 34;
  const padTop = 12;
  const { coords, max } = buildLineGeometry(points, width, height, padLeft, padBottom, padTop);
  const innerH = height - padTop - padBottom;
  const path = coords
    .map((coord, index) => `${index === 0 ? 'M' : 'L'}${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`)
    .join(' ');
  const baseline = padTop + innerH;
  const areaPath = area
    ? `${path} L${coords.at(-1)!.x.toFixed(1)} ${baseline} L${coords[0].x.toFixed(1)} ${baseline} Z`
    : '';
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  // X 轴标签过多时隔一个显示
  const labelEvery = points.length > 12 ? 2 : 1;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label={area ? '面积图' : '折线图'}
      className="chart-line-svg"
    >
      {ticks.map((tick) => {
        const y = padTop + innerH - tick * innerH;
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              x2={width - 8}
              y1={y}
              y2={y}
              stroke="var(--line)"
              strokeDasharray={tick === 0 ? undefined : '3 4'}
            />
            <text x={padLeft - 6} y={y + 3.5} textAnchor="end" className="chart-axis-text">
              {formatValue(max * tick)}
            </text>
          </g>
        );
      })}
      {area ? <path d={areaPath} fill={color} opacity={0.16} stroke="none" /> : null}
      <path d={path} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
      {coords.map((coord, index) => (
        <g key={`${points[index].label}-${index}`}>
          <circle cx={coord.x} cy={coord.y} r={3.2} fill={color}>
            <title>{`${points[index].label}：${formatValue(points[index].value)}${unit}`}</title>
          </circle>
          {index % labelEvery === 0 ? (
            <text
              x={coord.x}
              y={height - 12}
              textAnchor="middle"
              className="chart-axis-text"
            >
              {points[index].label}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

// ---------- 散点图：两个指标的相关性 ----------

export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
  color?: string;
}

export function ScatterChart({
  points,
  xLabel,
  yLabel,
  unitX = '',
  unitY = '',
  height = 240,
}: {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  unitX?: string;
  unitY?: string;
  height?: number;
}) {
  if (points.length === 0) {
    return <p className="chart-empty">暂无数据</p>;
  }
  const width = 560;
  const padLeft = 48;
  const padBottom = 40;
  const padTop = 14;
  const innerW = width - padLeft - 16;
  const innerH = height - padTop - padBottom;
  const maxX = niceAxisMax(Math.max(...points.map((point) => point.x), 0));
  const maxY = niceAxisMax(Math.max(...points.map((point) => point.y), 0));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="img"
      aria-label="散点图"
      className="chart-line-svg"
    >
      {ticks.map((tick) => {
        const y = padTop + innerH - tick * innerH;
        return (
          <g key={`y-${tick}`}>
            <line x1={padLeft} x2={width - 16} y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={padLeft - 6} y={y + 3.5} textAnchor="end" className="chart-axis-text">
              {formatValue(maxY * tick)}
            </text>
          </g>
        );
      })}
      {ticks.map((tick) => {
        const x = padLeft + tick * innerW;
        return (
          <g key={`x-${tick}`}>
            <line x1={x} x2={x} y1={padTop} y2={padTop + innerH} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={x} y={height - 22} textAnchor="middle" className="chart-axis-text">
              {formatValue(maxX * tick)}
            </text>
          </g>
        );
      })}
      <text x={width - 16} y={height - 6} textAnchor="end" className="chart-axis-label">
        {xLabel}{unitX}
      </text>
      <text x={4} y={padTop - 2} className="chart-axis-label">
        {yLabel}{unitY}
      </text>
      {points.map((point, index) => {
        const x = padLeft + (Math.max(point.x, 0) / maxX) * innerW;
        const y = padTop + innerH - (Math.max(point.y, 0) / maxY) * innerH;
        return (
          <circle
            key={`${point.label}-${index}`}
            cx={x}
            cy={y}
            r={5}
            fill={point.color ?? CHART_COLORS[index % CHART_COLORS.length]}
            opacity={0.85}
          >
            <title>{`${point.label}：${xLabel} ${formatValue(point.x)}${unitX} / ${yLabel} ${formatValue(point.y)}${unitY}`}</title>
          </circle>
        );
      })}
    </svg>
  );
}

// ---------- 雷达图：单个对象的多维画像 ----------

export interface RadarAxis {
  label: string;
  /** 0–1 归一化值 */
  value: number;
}

export function RadarChart({
  axes,
  size = 180,
  color = CHART_COLORS[0],
}: {
  axes: RadarAxis[];
  size?: number;
  color?: string;
}) {
  if (axes.length < 3) {
    return <p className="chart-empty">暂无数据</p>;
  }
  const center = size / 2;
  const radius = center - 30;
  const angleStep = (2 * Math.PI) / axes.length;
  const pointAt = (index: number, fraction: number): [number, number] => {
    const angle = -Math.PI / 2 + angleStep * index;
    return [
      center + Math.cos(angle) * radius * fraction,
      center + Math.sin(angle) * radius * fraction,
    ];
  };
  const ringPolygon = (fraction: number): string =>
    axes.map((_, index) => pointAt(index, fraction).map((v) => v.toFixed(1)).join(',')).join(' ');
  const shape = axes
    .map((axis, index) => pointAt(index, Math.min(Math.max(axis.value, 0), 1)).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      style={{ width: '100%', maxWidth: size }}
      role="img"
      aria-label="雷达图"
    >
      {[0.25, 0.5, 0.75, 1].map((fraction) => (
        <polygon
          key={fraction}
          points={ringPolygon(fraction)}
          fill="none"
          stroke="var(--line)"
          strokeDasharray={fraction === 1 ? undefined : '3 4'}
        />
      ))}
      {axes.map((axis, index) => {
        const [x, y] = pointAt(index, 1);
        const [lx, ly] = pointAt(index, 1.22);
        return (
          <g key={axis.label}>
            <line x1={center} y1={center} x2={x} y2={y} stroke="var(--line)" />
            <text
              x={lx}
              y={ly + 3}
              textAnchor={lx > center + 2 ? 'start' : lx < center - 2 ? 'end' : 'middle'}
              className="chart-axis-text"
            >
              {axis.label}
            </text>
          </g>
        );
      })}
      <polygon points={shape} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.8} />
      {axes.map((axis, index) => {
        const [x, y] = pointAt(index, Math.min(Math.max(axis.value, 0), 1));
        return (
          <circle key={`${axis.label}-dot`} cx={x} cy={y} r={2.6} fill={color}>
            <title>{`${axis.label}：${Math.round(axis.value * 100)}%`}</title>
          </circle>
        );
      })}
    </svg>
  );
}
