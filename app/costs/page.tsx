'use client';
import { Menu } from '@/components/Menu';
import { CostsView } from '@/components/CostsView';

export default function CostsPage() {
  return (
    <main className="screen page" aria-label="Costs">
      <Menu />
      <div className="bar"><b>Costs</b></div>
      <CostsView />
    </main>
  );
}
