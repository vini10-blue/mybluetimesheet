import { dayOfMonth, formatWeekRange, isoWeek, todayISO, weekDates, weekdayShort } from '../lib/dates';
import { formatHours, type TimeEntry } from '../lib/timesheet';

interface WeekCardProps {
  /** ISO date of the Monday starting the shown week. */
  monday: string;
  entries: readonly TimeEntry[];
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onPickDay: (iso: string) => void;
}

/** Mon–Sun strip with the hours booked per day — the same grid Fieldglass wants. */
export function WeekCard({ monday, entries, onPrev, onNext, onToday, onPickDay }: WeekCardProps) {
  const today = todayISO();
  const days = weekDates(monday);
  const perDay = new Map<string, number>();
  for (const e of entries) perDay.set(e.date, (perDay.get(e.date) ?? 0) + e.hours);
  const total = days.reduce((sum, d) => sum + (perDay.get(d) ?? 0), 0);
  const { week } = isoWeek(monday);
  const isCurrentWeek = days.includes(today);

  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <NavButton label="Previous week" onClick={onPrev}>
          <path d="m15 18-6-6 6-6" />
        </NavButton>
        <button
          type="button"
          onClick={onToday}
          className="text-center active:scale-[0.98] transition"
          aria-label="Jump to this week"
        >
          <p className="text-sm font-semibold text-slate-900">Week {week}</p>
          <p className="text-xs text-slate-500">
            {formatWeekRange(monday)}
            {!isCurrentWeek && <span className="text-[#0b3b5e]"> · tap for this week</span>}
          </p>
        </button>
        <NavButton label="Next week" onClick={onNext}>
          <path d="m9 18 6-6-6-6" />
        </NavButton>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map((iso) => {
          const hours = perDay.get(iso);
          const isToday = iso === today;
          const isWeekend = weekdayShort(iso) === 'Sat' || weekdayShort(iso) === 'Sun';
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onPickDay(iso)}
              aria-label={`Log hours for ${iso}`}
              className={`flex flex-col items-center rounded-xl py-2 ring-1 transition active:scale-[0.97] ${
                isToday
                  ? 'bg-[#0b3b5e] text-white ring-[#0b3b5e]'
                  : hours
                    ? 'bg-sky-50 text-slate-900 ring-sky-200'
                    : 'bg-slate-50 text-slate-500 ring-slate-100'
              }`}
            >
              <span className={`text-[10px] uppercase tracking-wide ${isToday ? 'text-sky-200' : isWeekend ? 'text-slate-400' : 'text-slate-500'}`}>
                {weekdayShort(iso)}
              </span>
              <span className="text-xs font-medium">{dayOfMonth(iso)}</span>
              <span className={`mt-1 text-sm font-semibold tabular-nums ${hours ? '' : isToday ? 'text-sky-300' : 'text-slate-300'}`}>
                {hours ? formatHours(hours) : '–'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-baseline justify-between border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-500">Week total</span>
        <span className="text-lg font-semibold tabular-nums text-slate-900">
          {formatHours(total)} <span className="text-xs font-normal text-slate-500">h</span>
        </span>
      </div>
    </section>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:scale-95 transition"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
