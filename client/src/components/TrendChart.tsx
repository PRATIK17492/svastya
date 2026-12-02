import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from './ui';

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
}

export function TrendChart({
  title,
  data,
  series,
  type = 'bar',
  unit,
  height = 200,
  emptyHint,
}: {
  title: string;
  data: Array<Record<string, string | number>>;
  series: TrendSeries[];
  type?: 'bar' | 'line';
  unit?: string;
  height?: number;
  emptyHint?: string;
}) {
  const hasValues = data.some((row) => series.some((entry) => Number(row[entry.key] ?? 0) > 0));
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-bold text-ink-900">{title}</h3>
        {unit ? <span className="text-[11px] font-medium text-ink-400">{unit}</span> : null}
      </div>
      {!hasValues ? (
        <div className="mt-3 flex h-[150px] items-center justify-center rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-4 text-center text-xs text-ink-500">
          {emptyHint ?? 'Add a few days of records to see trends.'}
        </div>
      ) : (
        <div className="mt-3" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {type === 'bar' ? (
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -22 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ecefed" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#748780' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#748780' }} axisLine={false} tickLine={false} width={42} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #d8dedb', fontSize: 12 }}
                  formatter={(value: unknown) => [`${value ?? ''}${unit ?? ''}`, '']}
                />
                {series.map((entry) => (
                  <Bar key={entry.key} dataKey={entry.key} name={entry.label} fill={entry.color} radius={[5, 5, 0, 0]} maxBarSize={26} />
                ))}
              </BarChart>
            ) : (
              <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -22 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ecefed" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#748780' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#748780' }} axisLine={false} tickLine={false} width={42} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #d8dedb', fontSize: 12 }}
                  formatter={(value: unknown) => [`${value ?? ''}${unit ?? ''}`, '']}
                />
                {series.map((entry) => (
                  <Line
                    key={entry.key}
                    type="monotone"
                    dataKey={entry.key}
                    name={entry.label}
                    stroke={entry.color}
                    strokeWidth={2.5}
                    dot={{ r: 3, strokeWidth: 0, fill: entry.color }}
                    activeDot={{ r: 4 }}
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
