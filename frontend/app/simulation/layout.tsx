import { DashboardFrame } from '@/components/DashboardFrame';
import { SimTrailProvider } from '@/components/SimTrail';

export default function SimulationLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <DashboardFrame>
      <SimTrailProvider>{children}</SimTrailProvider>
    </DashboardFrame>
  );
}
