// Dashboard — sales & orders for a chosen period (today / yesterday / last
// 7 days / this month / last month / custom dates), with the bar chart for
// the same period underneath. All numbers come straight from the orders table.

import { useEffect, useMemo, useState } from 'react'
import { Wallet, ShoppingCart, ClipboardList, Receipt } from 'lucide-react'
import StatCard from './StatCard'
import SalesChart from './SalesChart'
import { formatKWD } from '../../utils/formatPrice'
import { getSalesReport } from '../../services/dashboardService'

const DAY_MS = 86400000

const startOfDay = (d) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
const pad = (n) => String(n).padStart(2, '0')
const toInputValue = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
// <input type="date"> value -> local midnight (not UTC midnight)
const fromInputValue = (v) => {
  const [y, m, d] = v.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const PERIODS = [
  { id: 'today', label: 'اليوم' },
  { id: 'yesterday', label: 'امس' },
  { id: 'week', label: 'اخر 7 ايام' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'lastMonth', label: 'الشهر الماضي' },
  { id: 'custom', label: 'فترة محددة' },
]

// [from, to) in local time
function rangeFor(period, customFrom, customTo) {
  const today = startOfDay(new Date())
  switch (period) {
    case 'today':
      return [today, addDays(today, 1)]
    case 'yesterday':
      return [addDays(today, -1), today]
    case 'week':
      return [addDays(today, -6), addDays(today, 1)]
    case 'month':
      return [new Date(today.getFullYear(), today.getMonth(), 1), addDays(today, 1)]
    case 'lastMonth':
      return [new Date(today.getFullYear(), today.getMonth() - 1, 1), new Date(today.getFullYear(), today.getMonth(), 1)]
    case 'custom': {
      if (!customFrom || !customTo) return null
      const from = fromInputValue(customFrom)
      const to = addDays(fromInputValue(customTo), 1) // "to" date is inclusive
      return from < to ? [from, to] : null
    }
    default:
      return null
  }
}

const dayLabel = (d) => d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })

function describe(period, range) {
  if (!range) return ''
  const [from, to] = range
  const last = addDays(to, -1)
  if (period === 'today') return 'اليوم'
  if (period === 'yesterday') return 'امس'
  return Math.round((to - from) / DAY_MS) <= 1 ? dayLabel(from) : `من ${dayLabel(from)} الى ${dayLabel(last)}`
}

export default function SalesReport() {
  const [period, setPeriod] = useState('week')
  const [customFrom, setCustomFrom] = useState(toInputValue(addDays(startOfDay(new Date()), -29)))
  const [customTo, setCustomTo] = useState(toInputValue(startOfDay(new Date())))
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const range = useMemo(() => rangeFor(period, customFrom, customTo), [period, customFrom, customTo])
  const invalidCustom = period === 'custom' && !range

  useEffect(() => {
    if (!range) return
    let isMounted = true
    setLoading(true)
    setError(false)
    getSalesReport(range[0], range[1])
      .then((r) => isMounted && setReport(r))
      .catch((err) => {
        console.error('Failed to load sales report:', err.message)
        if (isMounted) setError(true)
      })
      .finally(() => isMounted && setLoading(false))
    return () => {
      isMounted = false
    }
  }, [range])

  const average = report && report.paidOrders > 0 ? report.paidSales / report.paidOrders : 0

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-gray-900">المبيعات والطلبات</h3>
            <p className="text-sm text-gray-400 mt-0.5">{describe(period, range)}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                  period === p.id ? 'bg-brand text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {period === 'custom' && (
          <div className="flex flex-wrap items-end gap-3 mt-4">
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">من</span>
              <input
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">الى</span>
              <input
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold"
              />
            </label>
            {invalidCustom && <p className="text-xs text-red-500 pb-2">اختر تاريخ بداية قبل او يساوي تاريخ النهاية</p>}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-5">
          <StatCard
            icon={Wallet}
            label="اجمالي المبيعات (المدفوعة)"
            value={report ? formatKWD(report.paidSales) : ''}
            loading={loading}
            error={error}
            accent="gold"
          />
          <StatCard
            icon={ShoppingCart}
            label="عدد الطلبات المدفوعة"
            value={report?.paidOrders}
            loading={loading}
            error={error}
          />
          <StatCard
            icon={ClipboardList}
            label={`كل الطلبات${report && report.unpaidOrders > 0 ? ` (منها ${report.unpaidOrders} غير مدفوع)` : ''}`}
            value={report?.allOrders}
            loading={loading}
            error={error}
          />
          <StatCard
            icon={Receipt}
            label="متوسط قيمة الطلب"
            value={report ? formatKWD(average) : ''}
            loading={loading}
            error={error}
          />
        </div>
      </div>

      <SalesChart
        data={report?.series}
        loading={loading}
        error={error}
        granularity={report?.granularity}
        subtitle={
          report?.granularity === 'month'
            ? 'حسب الشهر — الاعمدة للمبيعات المدفوعة'
            : 'حسب اليوم — الاعمدة للمبيعات المدفوعة'
        }
      />
    </div>
  )
}
