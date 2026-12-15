import { DashboardFrame } from '@/components/DashboardFrame';

export default function SimulationLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <DashboardFrame>{children}</DashboardFrame>;
}
