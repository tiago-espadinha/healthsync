import { useMemo, useState } from 'react';
import { HealthMetricForm } from '../components/HealthMetricForm';
import { HealthRecordList } from '../components/HealthRecordList';
import { WeeklyChart } from '../components/WeeklyChart';
import { HealthRecord, MetricType, METRIC_CONFIG } from '../types';

interface MetricsPageProps {
  records: HealthRecord[];
  onAddRecord: (type: MetricType, value: number, secondaryValue?: number) => void;
  onDeleteRecord: (id: string) => void;
  getWeeklyData: (type: MetricType) => { date: string; value: number }[];
  searchQuery?: string;
}

export function MetricsPage({ records, onAddRecord, onDeleteRecord, getWeeklyData, searchQuery = '' }: MetricsPageProps) {
  const [chartType, setChartType] = useState<MetricType>('heart_rate');
  const [filterType, setFilterType] = useState<MetricType | 'all'>('all');

  const filteredRecords = useMemo(() => {
    let result = records;
    if (filterType !== 'all') {
      result = result.filter(r => r.type === filterType);
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(r =>
        METRIC_CONFIG[r.type].label.toLowerCase().includes(q) ||
        r.value.toString().includes(q)
      );
    }
    return result;
  }, [records, filterType, searchQuery]);

  return (
    <div className="page-grid">
      <div>
        <HealthMetricForm onSubmit={onAddRecord} />
        <div className="glass-card mt-6">
          <div className="form-section-title">Chart View</div>
          <select
            value={chartType}
            onChange={(e) => setChartType(e.target.value as MetricType)}
            className="glass-input"
            aria-label="Select metric for chart"
          >
            {Object.entries(METRIC_CONFIG).map(([key, config]) => (
              <option key={key} value={key}>
                {config.icon} {config.label}
              </option>
            ))}
          </select>
        </div>
        <div className="glass-card mt-6">
          <div className="form-section-title">Filter Records</div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as MetricType | 'all')}
            className="glass-input"
            aria-label="Filter by metric type"
          >
            <option value="all">All Types</option>
            {Object.entries(METRIC_CONFIG).map(([key, config]) => (
              <option key={key} value={key}>
                {config.icon} {config.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <WeeklyChart
          data={getWeeklyData(chartType)}
          title={`${METRIC_CONFIG[chartType].label} Trend`}
        />
        <HealthRecordList records={filteredRecords} onDelete={onDeleteRecord} />
      </div>
    </div>
  );
}
