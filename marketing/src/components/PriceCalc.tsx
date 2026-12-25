'use client';
import { useState } from 'react';
import { MONTH_DAYS, DAY_RATE, monthlyPrice, MONTHLY_BUSES, taka, takaBn } from '@/lib/pricing';

export function PriceCalc({ bn = false }: { bn?: boolean }) {
  const [buses, setBuses] = useState(10);
  const money = bn ? takaBn : taka;
  const n = (v: number) => (bn ? v.toLocaleString('bn-BD') : String(v));
  return (
    <div className="calc">
      <p className="calc-total"><strong>{money(monthlyPrice(buses))}</strong> {bn ? 'প্রতি মাসে' : 'a month'}</p>
      <div className="calc-row">
        <label htmlFor="buses">{bn ? 'আপনার গাড়ির সংখ্যা' : 'Number of vehicles'}</label>
        <output htmlFor="buses">{n(buses)}</output>
      </div>
      <input id="buses" type="range" min={1} max={MONTHLY_BUSES} value={buses} onChange={(e) => setBuses(Number(e.target.value))} />
      <p className="calc-sum">{bn ? `${n(buses)}টি গাড়ি × ${n(MONTH_DAYS)} দিন × ${money(DAY_RATE)}` : `${n(buses)} ${buses === 1 ? 'vehicle' : 'vehicles'} × ${MONTH_DAYS} days × ${money(DAY_RATE)}`}</p>
    </div>
  );
}
