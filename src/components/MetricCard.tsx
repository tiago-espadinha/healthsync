interface MetricCardProps {
  title: string;
  value: string;
  change: string;
  changeType?: 'positive' | 'neutral' | 'negative';
}

export function MetricCard({ title, value, change, changeType = 'neutral' }: MetricCardProps) {
  return (
    <div className="glass-card">
      <div className="metric-card__title">{title}</div>
      <div className="metric-card__value">{value}</div>
      <div className={`metric-card__change metric-card__change--${changeType}`}>{change}</div>
    </div>
  );
}
