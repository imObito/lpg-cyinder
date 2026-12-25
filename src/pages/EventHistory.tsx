import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';
import type { EventRecord } from '../types/telemetry';

const CATEGORIES = [
  'all',
  'Gas leak detected',
  'Gas level returned to safe',
  'Manual trip',
  'Automatic trip',
  'Software reset',
  'Valve opened',
  'Valve closed',
  'Valve movement',
  'Master disconnected',
  'Slave disconnected',
  'Device reconnected',
  'Sensor error',
  'Configuration updated',
];

const PAGE_SIZE = 15;

export function EventHistory() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [severity, setSeverity] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEvents({
        search: search || undefined,
        category,
        severity,
        from: dateFrom || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      setEvents(res.items);
      setTotal(res.total);
    } catch {
      setEvents([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [search, category, severity, dateFrom, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Filter Bar */}
      <div className="glass-panel rounded-lg p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center gap-3 sm:gap-4">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            placeholder="Search events, descriptions, or devices…"
            aria-label="Search event history"
            className="w-full min-h-[44px] rounded-md border border-white/[0.08] bg-[#0F1115] pl-9 pr-3 py-2 text-base sm:text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#38BDF8] transition-colors"
          />
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5">
          <select
            value={category}
            onChange={(e) => {
              setPage(0);
              setCategory(e.target.value);
            }}
            aria-label="Filter by event category"
            className="min-h-[44px] rounded-md border border-white/[0.08] bg-[#0F1115] px-3 py-2 text-base sm:text-xs text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'All Categories' : c}
              </option>
            ))}
          </select>

          <select
            value={severity}
            onChange={(e) => {
              setPage(0);
              setSeverity(e.target.value);
            }}
            aria-label="Filter by severity"
            className="min-h-[44px] rounded-md border border-white/[0.08] bg-[#0F1115] px-3 py-2 text-base sm:text-xs text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(0);
              setDateFrom(e.target.value);
            }}
            aria-label="Filter from date"
            className="min-h-[44px] rounded-md border border-white/[0.08] bg-[#0F1115] px-3 py-2 text-base sm:text-xs text-[#F4F4F5] focus:border-[#38BDF8] transition-colors"
          />

          <a
            href={api.exportCsvUrl()}
            download="cylinder-guard-telemetry.csv"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#38BDF8] text-[#0F1115] text-xs font-semibold hover:bg-[#7DD3FC] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {/* Activity Table */}
      <div className="glass-panel rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Timestamp</th>
                <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Event</th>
                <th className="py-3.5 px-4 sm:px-5">Description</th>
                <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Source</th>
                <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Device</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#A1A1AA]">
                    Loading audit log…
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#A1A1AA]">
                    No events match the active filters.
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const Icon =
                    ev.severity === 'critical'
                      ? ShieldAlert
                      : ev.severity === 'warning'
                      ? AlertTriangle
                      : Info;
                  const tone =
                    ev.severity === 'critical'
                      ? 'text-[#EF4444]'
                      : ev.severity === 'warning'
                      ? 'text-[#F59E0B]'
                      : 'text-[#71717A]';
                  return (
                    <tr key={ev.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4 sm:px-5 font-mono text-xs tabular-nums text-[#A1A1AA] whitespace-nowrap">
                        {formatDateTime(ev.timestamp)}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#F4F4F5]">
                          <Icon className={`h-3.5 w-3.5 shrink-0 ${tone}`} />
                          {ev.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-xs text-[#D4D4D8] min-w-[220px] leading-relaxed">
                        {ev.description}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-xs text-[#A1A1AA] whitespace-nowrap">
                        {ev.source} · {ev.mode}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 font-mono text-xs text-[#A1A1AA] whitespace-nowrap">
                        {ev.device}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 border-t border-white/[0.08] text-xs text-[#A1A1AA]">
          <span className="font-mono tabular-nums">
            Showing {events.length} of {total} events
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex min-h-[44px] items-center gap-1 px-3.5 rounded-md border border-white/[0.08] hover:bg-white/[0.04] transition-colors disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="font-mono tabular-nums px-2 text-[#F4F4F5]">
              {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-[44px] items-center gap-1 px-3.5 rounded-md border border-white/[0.08] hover:bg-white/[0.04] transition-colors disabled:opacity-40"
              aria-label="Next page"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
