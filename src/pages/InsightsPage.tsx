import type { HealthRecord } from '../types';
import { calculateAllInsights, type MetricInsight } from '../utils/healthInsights';
import { EmptyState } from '../components/EmptyState';

interface InsightsPageProps {
  records: HealthRecord[];
}

function TrendIcon({ trend }: { trend: 'up' | 'down' | 'stable' }) {
  if (trend === 'up') return <span className="text-success">↑</span>;
  if (trend === 'down') return <span className="text-danger">↓</span>;
  return <span className="text-muted">→</span>;
}

function InsightCard({ insight }: { insight: MetricInsight }) {
  return (
    <div className="glass-card insight-card">
      <div className="insight-card__header">
        <span className="insight-card__icon">{insight.icon}</span>
        <div>
          <div className="font-semibold">{insight.label}</div>
          <div className="text-muted text-xs">{insight.recordCount} records</div>
        </div>
      </div>

      <div className="insight-stats">
        <div className="insight-stats__item">
          <div className="insight-stats__label">Current</div>
          <div className="insight-stats__value">{insight.current} <span className="text-muted text-xs">{insight.unit}</span></div>
        </div>
        <div className="insight-stats__item">
          <div className="insight-stats__label">Average</div>
          <div className="insight-stats__value">{insight.average} <span className="text-muted text-xs">{insight.unit}</span></div>
        </div>
        <div className="insight-stats__item">
          <div className="insight-stats__label">Min</div>
          <div className="insight-stats__value">{insight.min} <span className="text-muted text-xs">{insight.unit}</span></div>
        </div>
        <div className="insight-stats__item">
          <div className="insight-stats__label">Max</div>
          <div className="insight-stats__value">{insight.max} <span className="text-muted text-xs">{insight.unit}</span></div>
        </div>
      </div>

      <div className="insight-trend">
        <div className="text-sm">
          <span className="text-muted">Weekly trend</span>
        </div>
        <div className="insight-trend__value">
          <TrendIcon trend={insight.trend} />
          <span className={`font-semibold ${
            insight.trend === 'up' ? 'text-success' :
            insight.trend === 'down' ? 'text-danger' :
            'text-muted'
          }`}>
            {insight.weeklyChange !== null ? `${insight.weeklyChange > 0 ? '+' : ''}${insight.weeklyChange}%` : 'N/A'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function InsightsPage({ records }: InsightsPageProps) {
  const insights = calculateAllInsights(records);

  return (
    <div>
      <div className="glass-card dashboard-summary">
        <h2 className="form-section-title">Health Insights</h2>
        <p className="text-muted text-sm">
          Comprehensive analysis of your health metrics. Track trends, compare averages, and understand your wellness patterns.
        </p>
      </div>

      {insights.length === 0 ? (
        <div className="glass-card mt-6">
          <EmptyState
            icon="📈"
            title="No insights available"
            description="Start recording health metrics to see personalized insights and trend analysis."
          />
        </div>
      ) : (
        <div className="insights-grid">
          {insights.map(insight => (
            <InsightCard key={insight.type} insight={insight} />
          ))}
        </div>
      )}
    </div>
  );
}
