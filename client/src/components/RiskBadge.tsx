import { RiskLevel } from '../types';

interface RiskBadgeProps {
  riskLevel: RiskLevel;
}

export function RiskBadge({ riskLevel }: RiskBadgeProps) {
  const slug = riskLevel.toLowerCase().replace(/\s+/g, '-');
  return <span className={`risk-badge risk-${slug}`}>{riskLevel} Risk</span>;
}
