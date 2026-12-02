import type { Meta, StoryObj } from '@storybook/react';
import React, { useEffect, useRef } from 'react';
import { registerChartElement } from './LpChartElement';
import type { LpChartConfig } from './types';

// Register the web component for Storybook
registerChartElement();

/**
 * Wrapper component to render <lp-chart> in Storybook (React environment).
 */
function ChartWrapper({ config }: { config: LpChartConfig }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (ref.current) {
      (ref.current as any).config = config;
    }
  }, [config]);

  return React.createElement('lp-chart', { ref, style: { display: 'block', width: '100%' } });
}

const meta: Meta<typeof ChartWrapper> = {
  title: 'Molecules/Chart/WebComponent',
  component: ChartWrapper,
  parameters: {
    docs: {
      description: {
        component: `
## \`<lp-chart>\` Web Component

A config-driven chart web component wrapping ag-charts-community.
Works in any framework (Angular 7+, React, Vue, vanilla HTML) without the host app installing ag-charts.

### Usage
\`\`\`html
<lp-chart id="myChart"></lp-chart>
<script>
  document.getElementById('myChart').config = {
    type: 'bar',
    data: [...],
    series: [{ xKey: 'category', yKey: 'value' }],
  };
</script>
\`\`\`
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ChartWrapper>;

// ── Bar Chart (Vertical) ──

export const BarVertical: Story = {
  name: 'Bar Chart (Vertical)',
  args: {
    config: {
      type: 'bar',
      height: 400,
      title: { text: 'Monthly Revenue' },
      data: [
        { month: 'Jan', revenue: 150000 },
        { month: 'Feb', revenue: 185000 },
        { month: 'Mar', revenue: 172000 },
        { month: 'Apr', revenue: 198000 },
        { month: 'May', revenue: 210000 },
        { month: 'Jun', revenue: 195000 },
      ],
      series: [{ type: 'bar', xKey: 'month', yKey: 'revenue', yName: 'Revenue ($)' }],
      onClick: (event) => console.log('Bar clicked:', event.datum),
    },
  },
};

// ── Bar Chart (Horizontal) — OnCare Facility Spending ──

export const BarHorizontal: Story = {
  name: 'Bar Chart (Horizontal) — Facility Spending',
  args: {
    config: {
      type: 'bar',
      direction: 'horizontal',
      height: 400,
      title: { text: 'Facility Spending (Top 10)' },
      data: [
        { facility: 'Sunrise Care', spend: 185000 },
        { facility: 'Oak Valley', spend: 142000 },
        { facility: 'Pine Ridge', spend: 98000 },
        { facility: 'Maple Gardens', spend: 87000 },
        { facility: 'Cedar Heights', spend: 76000 },
        { facility: 'Willow Brook', spend: 65000 },
        { facility: 'Elm Court', spend: 54000 },
        { facility: 'Birch Lane', spend: 48000 },
        { facility: 'Ash Grove', spend: 42000 },
        { facility: 'Hazel Park', spend: 38000 },
      ],
      series: [
        { type: 'bar', xKey: 'facility', yKey: 'spend', yName: 'Spend ($)', direction: 'horizontal' },
      ],
      onClick: (event) => console.log('Facility clicked:', event.datum),
    },
  },
};

// ── Pie Chart — OnCare Category Spending ──

export const PieChart: Story = {
  name: 'Pie Chart — Category Spending',
  args: {
    config: {
      type: 'pie',
      height: 400,
      title: { text: 'Spending by Category (Top 10)' },
      data: [
        { category: 'Medical Supplies', spend: 320000 },
        { category: 'Pharmaceuticals', spend: 280000 },
        { category: 'Food & Nutrition', spend: 195000 },
        { category: 'Maintenance', spend: 145000 },
        { category: 'Staffing Agency', spend: 120000 },
        { category: 'Utilities', spend: 95000 },
        { category: 'Office Supplies', spend: 65000 },
        { category: 'Technology', spend: 55000 },
        { category: 'Insurance', spend: 45000 },
        { category: 'Transportation', spend: 35000 },
      ],
      series: [
        {
          type: 'pie',
          angleKey: 'spend',
          calloutLabelKey: 'category',
          legendItemKey: 'category',
        },
      ],
      legend: { enabled: true, position: 'right' },
      onClick: (event) => console.log('Slice clicked:', event.datum),
    },
  },
};

// ── Line Chart — OnCare Vendor Spending Over Time ──

export const LineChart: Story = {
  name: 'Line Chart — Vendor Spending Over Time',
  args: {
    config: {
      type: 'line',
      height: 400,
      title: { text: 'Vendor Spending Over Time' },
      subtitle: { text: 'Monthly totals (last 6 months)' },
      data: [
        { month: 'Jan', vendorA: 45000, vendorB: 32000, vendorC: 28000 },
        { month: 'Feb', vendorA: 52000, vendorB: 38000, vendorC: 25000 },
        { month: 'Mar', vendorA: 48000, vendorB: 35000, vendorC: 31000 },
        { month: 'Apr', vendorA: 61000, vendorB: 42000, vendorC: 29000 },
        { month: 'May', vendorA: 55000, vendorB: 39000, vendorC: 33000 },
        { month: 'Jun', vendorA: 58000, vendorB: 44000, vendorC: 35000 },
      ],
      series: [
        { type: 'line', xKey: 'month', yKey: 'vendorA', yName: 'MedSupply Co' },
        { type: 'line', xKey: 'month', yKey: 'vendorB', yName: 'PharmaCorp' },
        { type: 'line', xKey: 'month', yKey: 'vendorC', yName: 'NutriCare Ltd' },
      ],
      legend: { enabled: true, position: 'bottom' },
      onClick: (event) => console.log('Point clicked:', event.datum),
    },
  },
};

// ── Multi-Series Bar Chart ──

export const MultiSeriesBar: Story = {
  name: 'Multi-Series Bar Chart',
  args: {
    config: {
      type: 'bar',
      height: 400,
      title: { text: 'Quarterly Comparison' },
      data: [
        { quarter: 'Q1', actual: 450000, budget: 500000 },
        { quarter: 'Q2', actual: 520000, budget: 500000 },
        { quarter: 'Q3', actual: 480000, budget: 520000 },
        { quarter: 'Q4', actual: 610000, budget: 550000 },
      ],
      series: [
        { type: 'bar', xKey: 'quarter', yKey: 'actual', yName: 'Actual Spend' },
        { type: 'bar', xKey: 'quarter', yKey: 'budget', yName: 'Budget' },
      ],
      legend: { enabled: true, position: 'bottom' },
    },
  },
};
