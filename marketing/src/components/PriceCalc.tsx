'use client';
import { useState } from 'react';
import { BASE_BUSES, BASE_PRICE, EXTRA_BUS, extraBuses, monthlyPrice, OFFER, REGULAR, taka, takaBn } from '@/lib/pricing';

const MAX = 60;

export function PriceCalc({ bn = false }: { bn?: boolean }) {
  const [buses, setBuses] = useState(10);
  const money = bn ? takaBn : taka;
  const n = (v: number) => (bn ? v.toLocaleString('bn-BD') : String(v));
  const extra = extraBuses(buses);
  return (
    <div className="calc">
      <p className="calc-total"><strong>{money(monthlyPrice(buses))}</strong> {OFFER && <><span className="sr-only">{bn ? 'নিয়মিত মূল্য ' : 'instead of '}</span><s>{money(monthlyPrice(buses, REGULAR))}</s> </>}{bn ? 'প্রতি মাসে' : 'a month'}</p>
      <div className="calc-row">
        <label htmlFor="buses">{bn ? 'আপনার গাড়ির সংখ্যা' : 'Number of vehicles'}</label>
        <output htmlFor="buses">{n(buses)}</output>
      </div>
      <input id="buses" type="range" min={1} max={MAX} value={buses} onChange={(e) => setBuses(Number(e.target.value))} />
      <p className="calc-sum">
        {extra
          ? bn ? `${money(BASE_PRICE)} প্ল্যান, সঙ্গে ${n(extra)}টি বাড়তি গাড়ি × ${money(EXTRA_BUS)}` : `${money(BASE_PRICE)} plan, plus ${n(extra)} extra ${extra === 1 ? 'vehicle' : 'vehicles'} × ${money(EXTRA_BUS)}`
          : bn ? `${n(BASE_BUSES)}টি পর্যন্ত গাড়ি এই মূল্যেই` : `The plan includes up to ${BASE_BUSES} vehicles`}
      </p>
    </div>
  );
}
