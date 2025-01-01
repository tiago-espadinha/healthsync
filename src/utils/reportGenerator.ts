import { jsPDF } from 'jspdf';
import { HealthRecord, Appointment, Medication, METRIC_CONFIG } from '../types';
import { calculateAllInsights } from './healthInsights';

interface ReportData {
  records: HealthRecord[];
  appointments: Appointment[];
  medications: Medication[];
  userName?: string;
}

export function generateHealthReport({ records, appointments, medications, userName }: ReportData): void {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 20;

  // Header
  doc.setFontSize(22);
  doc.setTextColor(59, 130, 246); // primary blue
  doc.text('HealthSync Report', pageWidth / 2, y, { align: 'center' });
  y += 10;

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139); // muted
  doc.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, pageWidth / 2, y, { align: 'center' });
  if (userName) {
    y += 5;
    doc.text(`Patient: ${userName}`, pageWidth / 2, y, { align: 'center' });
  }
  y += 12;

  // Divider
  doc.setDrawColor(59, 130, 246);
  doc.setLineWidth(0.5);
  doc.line(20, y, pageWidth - 20, y);
  y += 10;

  // Health Insights Summary
  const insights = calculateAllInsights(records);
  if (insights.length > 0) {
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Health Metrics Summary', 20, y);
    y += 8;

    doc.setFontSize(10);
    insights.forEach(insight => {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }

      doc.setTextColor(30, 41, 59);
      doc.text(`${insight.label}`, 25, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`Current: ${insight.current} ${insight.unit}  |  Avg: ${insight.average} ${insight.unit}  |  Min: ${insight.min}  |  Max: ${insight.max}`, 70, y);
      y += 6;

      if (insight.weeklyChange !== null) {
        const trendText = insight.trend === 'up' ? '↑' : insight.trend === 'down' ? '↓' : '→';
        doc.text(`  Weekly change: ${trendText} ${insight.weeklyChange > 0 ? '+' : ''}${insight.weeklyChange}%`, 70, y);
        y += 6;
      }
      y += 2;
    });
    y += 5;
  }

  // Recent Health Records
  const recentRecords = records
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
    .slice(0, 20);

  if (recentRecords.length > 0) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Recent Health Records', 20, y);
    y += 8;

    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Date', 25, y);
    doc.text('Type', 60, y);
    doc.text('Value', 110, y);
    y += 5;

    doc.setDrawColor(200, 200, 200);
    doc.line(25, y, pageWidth - 20, y);
    y += 4;

    doc.setTextColor(30, 41, 59);
    recentRecords.forEach(record => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }

      const config = METRIC_CONFIG[record.type];
      const dateStr = new Date(record.recordedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      doc.text(dateStr, 25, y);
      doc.text(config.label, 60, y);
      doc.text(`${record.value} ${config.unit}`, 110, y);
      y += 5;
    });
    y += 8;
  }

  // Medications
  if (medications.length > 0) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Medications', 20, y);
    y += 8;

    doc.setFontSize(10);
    medications.forEach(med => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      doc.setTextColor(30, 41, 59);
      doc.text(`• ${med.name}`, 25, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`${med.dosage || 'No dosage specified'} — ${formatTime12(med.time)}`, 70, y);
      y += 6;
    });
    y += 8;
  }

  // Upcoming Appointments
  const upcoming = appointments
    .filter(a => new Date(`${a.date}T${a.time}`) >= new Date() && a.status !== 'cancelled')
    .sort((a, b) => new Date(`${a.date}T${a.time}`).getTime() - new Date(`${b.date}T${b.time}`).getTime())
    .slice(0, 10);

  if (upcoming.length > 0) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Upcoming Appointments', 20, y);
    y += 8;

    doc.setFontSize(10);
    upcoming.forEach(apt => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      const dateStr = new Date(apt.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      doc.setTextColor(30, 41, 59);
      doc.text(`• ${apt.doctorName}`, 25, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`${dateStr} at ${formatTime12(apt.time)} — ${apt.type}`, 70, y);
      y += 6;
    });
  }

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text(`HealthSync — Page ${i} of ${pageCount}`, pageWidth / 2, 290, { align: 'center' });
  }

  doc.save(`healthsync-report-${new Date().toISOString().split('T')[0]}.pdf`);
}

function formatTime12(timeStr: string): string {
  const [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${minutes} ${ampm}`;
}
