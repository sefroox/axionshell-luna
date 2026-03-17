
import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, AreaChart, Area } from 'recharts';
import { 
    AlertTriangle, TrendingUp, TrendingDown, CheckCircle, Clock, AlertCircle, 
    Euro, Calendar, ArrowUpRight, ArrowDownRight, FileText, Users,
    Wallet, CreditCard, Receipt, Target, Bell, ChevronRight
} from 'lucide-react';
import { Invoice, Project, InvoiceStatus, SystemNotification } from '../types';

interface DashboardProps {
    invoices: Invoice[];
    projects: Project[];
    notifications?: SystemNotification[];
    onNavigate?: (page: string) => void;
    allowedModules?: string[];
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d'];

const Dashboard: React.FC<DashboardProps> = ({ invoices, projects, notifications = [], onNavigate, allowedModules }) => {
    const hasModule = (mod: string) => !allowedModules || allowedModules.length === 0 || allowedModules.includes(mod);
    // Separate incoming and outgoing invoices
    const incomingInvoices = useMemo(() => invoices.filter(i => i.type === 'incoming'), [invoices]);
    const outgoingInvoices = useMemo(() => invoices.filter(i => i.type === 'outgoing'), [invoices]);

    // Calculate KPIs
    const kpis = useMemo(() => {
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
        const lastMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;

        // Revenue (Ausgangsrechnungen)
        const revenueThisMonth = outgoingInvoices
            .filter(i => {
                const d = new Date(i.date);
                return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
            })
            .reduce((sum, i) => sum + i.amount, 0);

        const revenueLastMonth = outgoingInvoices
            .filter(i => {
                const d = new Date(i.date);
                return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
            })
            .reduce((sum, i) => sum + i.amount, 0);

        // Expenses (Eingangsrechnungen)
        const expensesThisMonth = incomingInvoices
            .filter(i => {
                const d = new Date(i.date);
                return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
            })
            .reduce((sum, i) => sum + i.amount, 0);

        const expensesLastMonth = incomingInvoices
            .filter(i => {
                const d = new Date(i.date);
                return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
            })
            .reduce((sum, i) => sum + i.amount, 0);

        // Open receivables (offene Forderungen)
        const openReceivables = outgoingInvoices
            .filter(i => i.status !== InvoiceStatus.PAID)
            .reduce((sum, i) => sum + (i.amount - (i.paidAmount || 0)), 0);

        // Open payables (offene Verbindlichkeiten)
        const openPayables = incomingInvoices
            .filter(i => i.status !== InvoiceStatus.PAID)
            .reduce((sum, i) => sum + (i.amount - (i.paidAmount || 0)), 0);

        // Overdue invoices
        const overdueIncoming = incomingInvoices.filter(i => 
            i.status === InvoiceStatus.OVERDUE || 
            (i.dueDate && new Date(i.dueDate) < now && i.status !== InvoiceStatus.PAID)
        ).length;

        const overdueOutgoing = outgoingInvoices.filter(i => 
            i.status === InvoiceStatus.OVERDUE || 
            i.status === InvoiceStatus.REMINDER ||
            i.status === InvoiceStatus.DUNNING_1 ||
            i.status === InvoiceStatus.DUNNING_2 ||
            i.status === InvoiceStatus.LEGAL ||
            (i.dueDate && new Date(i.dueDate) < now && i.status !== InvoiceStatus.PAID)
        ).length;

        // Calculate trends
        const revenueTrend = revenueLastMonth > 0 
            ? ((revenueThisMonth - revenueLastMonth) / revenueLastMonth * 100) 
            : revenueThisMonth > 0 ? 100 : 0;

        const expensesTrend = expensesLastMonth > 0 
            ? ((expensesThisMonth - expensesLastMonth) / expensesLastMonth * 100) 
            : expensesThisMonth > 0 ? 100 : 0;

        // Cashflow
        const cashflow = revenueThisMonth - expensesThisMonth;

        // Critical projects
        const criticalProjects = projects.filter(p => p.budgetUsed / p.budgetTotal > 0.9).length;

        return {
            revenueThisMonth,
            revenueLastMonth,
            revenueTrend,
            expensesThisMonth,
            expensesLastMonth,
            expensesTrend,
            openReceivables,
            openPayables,
            overdueIncoming,
            overdueOutgoing,
            cashflow,
            criticalProjects,
            activeProjects: projects.length,
            openIncomingInvoices: incomingInvoices.filter(i => i.status !== 'paid' && i.status !== 'cancelled').length,
            openOutgoingInvoices: outgoingInvoices.filter(i => i.status !== 'paid' && i.status !== 'cancelled').length
        };
    }, [invoices, projects, incomingInvoices, outgoingInvoices]);

    // Monthly data for charts (last 6 months)
    const monthlyData = useMemo(() => {
        const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
        const now = new Date();
        const data = [];

        for (let i = 5; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const month = date.getMonth();
            const year = date.getFullYear();

            const revenue = outgoingInvoices
                .filter(inv => {
                    const d = new Date(inv.date);
                    return d.getMonth() === month && d.getFullYear() === year;
                })
                .reduce((sum, inv) => sum + inv.amount, 0);

            const expenses = incomingInvoices
                .filter(inv => {
                    const d = new Date(inv.date);
                    return d.getMonth() === month && d.getFullYear() === year;
                })
                .reduce((sum, inv) => sum + inv.amount, 0);

            data.push({
                name: months[month],
                einnahmen: revenue,
                ausgaben: expenses,
                cashflow: revenue - expenses
            });
        }

        return data;
    }, [incomingInvoices, outgoingInvoices]);

    // Upcoming due dates (next 7 days)
    const upcomingDueDates = useMemo(() => {
        const now = new Date();
        const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        
        return [...incomingInvoices, ...outgoingInvoices]
            .filter(inv => {
                if (!inv.dueDate || inv.status === InvoiceStatus.PAID) return false;
                const dueDate = new Date(inv.dueDate);
                return dueDate >= now && dueDate <= in7Days;
            })
            .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())
            .slice(0, 5);
    }, [incomingInvoices, outgoingInvoices]);

    // Expense categories
    const expenseCategories = useMemo(() => {
        const categories: Record<string, number> = {};
        incomingInvoices.forEach(inv => {
            const cat = inv.category || 'Sonstiges';
            categories[cat] = (categories[cat] || 0) + inv.amount;
        });
        return Object.entries(categories)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5);
    }, [incomingInvoices]);

    // Format currency
    const formatCurrency = (value: number) => {
        return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value);
    };

    // Unread notifications
    const unreadNotifications = notifications.filter(n => !n.read).slice(0, 3);

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header */}
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Dashboard</h1>
                    <p className="text-sm text-slate-500">Übersicht über Ihre Finanzen und Projekte</p>
                </div>
                <div className="text-right">
                    <p className="text-sm text-slate-500">{new Date().toLocaleDateString('de-DE', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
            </div>

            {/* Main KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {/* Revenue */}
                <div 
                    onClick={() => onNavigate?.('outgoing')}
                    className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 hover:shadow-md transition-all cursor-pointer group"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div className="p-2 bg-green-100 rounded-lg text-green-600">
                            <TrendingUp size={20} />
                        </div>
                        {kpis.revenueTrend !== 0 && (
                            <span className={`text-xs font-medium flex items-center ${kpis.revenueTrend > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {kpis.revenueTrend > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                {Math.abs(kpis.revenueTrend).toFixed(0)}%
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">Umsatz (Monat)</p>
                    <p className="text-xl font-bold text-slate-900">{formatCurrency(kpis.revenueThisMonth)}</p>
                    <div className="mt-2 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-green-500 rounded-full" style={{ width: `${Math.min(100, (kpis.revenueThisMonth / Math.max(kpis.revenueLastMonth, 1)) * 100)}%` }}></div>
                    </div>
                </div>

                {/* Expenses */}
                <div 
                    onClick={() => onNavigate?.('invoices')}
                    className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 hover:shadow-md transition-all cursor-pointer"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div className="p-2 bg-red-100 rounded-lg text-red-600">
                            <TrendingDown size={20} />
                        </div>
                        {kpis.expensesTrend !== 0 && (
                            <span className={`text-xs font-medium flex items-center ${kpis.expensesTrend < 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {kpis.expensesTrend > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                {Math.abs(kpis.expensesTrend).toFixed(0)}%
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">Ausgaben (Monat)</p>
                    <p className="text-xl font-bold text-slate-900">{formatCurrency(kpis.expensesThisMonth)}</p>
                    <div className="mt-2 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-red-500 rounded-full" style={{ width: `${Math.min(100, (kpis.expensesThisMonth / Math.max(kpis.expensesLastMonth, 1)) * 100)}%` }}></div>
                    </div>
                </div>

                {/* Open Receivables */}
                <div 
                    onClick={() => onNavigate?.('outgoing')}
                    className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 hover:shadow-md transition-all cursor-pointer"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div className="p-2 bg-blue-100 rounded-lg text-blue-600">
                            <Receipt size={20} />
                        </div>
                        {kpis.overdueOutgoing > 0 && (
                            <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-medium rounded-full">
                                {kpis.overdueOutgoing} überfällig
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">Offene Forderungen</p>
                    <p className="text-xl font-bold text-slate-900">{formatCurrency(kpis.openReceivables)}</p>
                </div>

                {/* Open Payables */}
                <div 
                    onClick={() => onNavigate?.('invoices')}
                    className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 hover:shadow-md transition-all cursor-pointer"
                >
                    <div className="flex items-center justify-between mb-2">
                        <div className="p-2 bg-amber-100 rounded-lg text-amber-600">
                            <CreditCard size={20} />
                        </div>
                        {kpis.overdueIncoming > 0 && (
                            <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-medium rounded-full">
                                {kpis.overdueIncoming} überfällig
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">Offene Verbindl.</p>
                    <p className="text-xl font-bold text-slate-900">{formatCurrency(kpis.openPayables)}</p>
                </div>
            </div>

            {/* Cashflow Banner */}
            <div className={`p-4 rounded-xl border-2 ${kpis.cashflow >= 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className={`p-3 rounded-xl ${kpis.cashflow >= 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                            <Wallet size={24} />
                        </div>
                        <div>
                            <p className={`text-sm font-medium ${kpis.cashflow >= 0 ? 'text-green-700' : 'text-red-700'}`}>Cashflow (Monat)</p>
                            <p className={`text-2xl font-bold ${kpis.cashflow >= 0 ? 'text-green-800' : 'text-red-800'}`}>
                                {kpis.cashflow >= 0 ? '+' : ''}{formatCurrency(kpis.cashflow)}
                            </p>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className={`text-sm ${kpis.cashflow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            Einnahmen: {formatCurrency(kpis.revenueThisMonth)}
                        </p>
                        <p className={`text-sm ${kpis.cashflow >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            Ausgaben: {formatCurrency(kpis.expensesThisMonth)}
                        </p>
                    </div>
                </div>
            </div>

            {/* Main Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Charts */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Revenue vs Expenses Chart */}
                    <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                        <h3 className="text-lg font-semibold mb-4 text-slate-800">Einnahmen vs. Ausgaben (6 Monate)</h3>
                        <div className="h-64 min-h-[200px]">
                            <ResponsiveContainer width="100%" height="100%" minHeight={200}>
                                <AreaChart data={monthlyData}>
                                    <defs>
                                        <linearGradient id="colorEinnahmen" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                                            <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                                        </linearGradient>
                                        <linearGradient id="colorAusgaben" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                                            <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    <XAxis dataKey="name" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                                    <YAxis stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `€${(v/1000).toFixed(0)}k`} />
                                    <Tooltip 
                                        contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}}
                                        formatter={(value: number) => formatCurrency(value)}
                                    />
                                    <Area type="monotone" dataKey="einnahmen" stroke="#10b981" fillOpacity={1} fill="url(#colorEinnahmen)" strokeWidth={2} name="Einnahmen" />
                                    <Area type="monotone" dataKey="ausgaben" stroke="#ef4444" fillOpacity={1} fill="url(#colorAusgaben)" strokeWidth={2} name="Ausgaben" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Bottom Row */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Expense Categories */}
                        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                            <h3 className="text-lg font-semibold mb-4 text-slate-800">Top Kostenarten</h3>
                            {expenseCategories.length > 0 ? (
                                <div className="space-y-3">
                                    {expenseCategories.map((cat, i) => {
                                        const total = expenseCategories.reduce((s, c) => s + c.value, 0);
                                        const percent = total > 0 ? (cat.value / total * 100) : 0;
                                        return (
                                            <div key={cat.name}>
                                                <div className="flex justify-between text-sm mb-1">
                                                    <span className="text-slate-600">{cat.name}</span>
                                                    <span className="font-medium text-slate-900">{formatCurrency(cat.value)}</span>
                                                </div>
                                                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                                    <div 
                                                        className="h-full rounded-full" 
                                                        style={{ width: `${percent}%`, backgroundColor: COLORS[i % COLORS.length] }}
                                                    ></div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-slate-500 text-sm">Keine Daten vorhanden</p>
                            )}
                        </div>

                        {/* Quick Stats */}
                        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                            <h3 className="text-lg font-semibold mb-4 text-slate-800">Übersicht</h3>
                            <div className="space-y-4">
                                {hasModule('projects') && <div 
                                    onClick={() => onNavigate?.('projects')}
                                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        <Target className="w-5 h-5 text-blue-600" />
                                        <span className="text-sm text-slate-600">Aktive Projekte</span>
                                    </div>
                                    <span className="font-bold text-slate-900">{kpis.activeProjects}</span>
                                </div>}
                                {hasModule('projects') && <div 
                                    onClick={() => onNavigate?.('projects')}
                                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        <AlertTriangle className="w-5 h-5 text-orange-600" />
                                        <span className="text-sm text-slate-600">Kritische Budgets</span>
                                    </div>
                                    <span className={`font-bold ${kpis.criticalProjects > 0 ? 'text-orange-600' : 'text-slate-900'}`}>
                                        {kpis.criticalProjects}
                                    </span>
                                </div>}
                                {hasModule('dunning') && <div 
                                    onClick={() => onNavigate?.('dunning')}
                                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        <AlertCircle className="w-5 h-5 text-red-600" />
                                        <span className="text-sm text-slate-600">Überfällige Forderungen</span>
                                    </div>
                                    <span className={`font-bold ${kpis.overdueOutgoing > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                                        {kpis.overdueOutgoing}
                                    </span>
                                </div>}
                                {hasModule('invoices-in') && <div 
                                    onClick={() => onNavigate?.('invoices')}
                                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        <FileText className="w-5 h-5 text-red-500" />
                                        <span className="text-sm text-slate-600">Offene Eingangsrechnungen</span>
                                    </div>
                                    <span className={`font-bold ${kpis.openIncomingInvoices > 0 ? 'text-red-600' : 'text-slate-900'}`}>{kpis.openIncomingInvoices}</span>
                                </div>}
                                {hasModule('invoices-out') && <div onClick={() => onNavigate?.('outgoing')} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors">
                                    <div className="flex items-center gap-3">
                                        <FileText className="w-5 h-5 text-green-500" />
                                        <span className="text-sm text-slate-600">Offene Ausgangsrechnungen</span>
                                    </div>
                                    <span className={`font-bold ${kpis.openOutgoingInvoices > 0 ? 'text-green-600' : 'text-slate-900'}`}>{kpis.openOutgoingInvoices}</span>
                                </div>}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Sidebar */}
                <div className="space-y-6">
                    {/* Upcoming Due Dates */}
                    <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                                <Calendar className="w-5 h-5 text-slate-500" />
                                Anstehende Fälligkeiten
                            </h3>
                        </div>
                        {upcomingDueDates.length > 0 ? (
                            <div className="space-y-3">
                                {upcomingDueDates.map(inv => {
                                    const dueDate = new Date(inv.dueDate!);
                                    const isToday = dueDate.toDateString() === new Date().toDateString();
                                    const isTomorrow = dueDate.toDateString() === new Date(Date.now() + 86400000).toDateString();
                                    
                                    return (
                                        <div 
                                            key={inv.id}
                                            onClick={() => onNavigate?.(inv.type === 'incoming' ? 'invoices' : 'outgoing')}
                                            className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                                                isToday ? 'bg-red-50 border-red-200 hover:bg-red-100' :
                                                isTomorrow ? 'bg-amber-50 border-amber-200 hover:bg-amber-100' :
                                                'bg-slate-50 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className={`text-xs font-medium px-2 py-0.5 rounded ${
                                                    isToday ? 'bg-red-100 text-red-700' :
                                                    isTomorrow ? 'bg-amber-100 text-amber-700' :
                                                    'bg-slate-200 text-slate-600'
                                                }`}>
                                                    {isToday ? 'Heute' : isTomorrow ? 'Morgen' : dueDate.toLocaleDateString('de-DE')}
                                                </span>
                                                <span className={`text-xs ${inv.type === 'incoming' ? 'text-red-600' : 'text-green-600'}`}>
                                                    {inv.type === 'incoming' ? 'Ausgang' : 'Eingang'}
                                                </span>
                                            </div>
                                            <p className="font-medium text-slate-900 mt-1 text-sm">{inv.number}</p>
                                            <p className="text-xs text-slate-500">{inv.supplier || inv.customer}</p>
                                            <p className="font-bold text-slate-900 mt-1">{formatCurrency(inv.amount - (inv.paidAmount || 0))}</p>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="text-slate-500 text-sm text-center py-4">Keine Fälligkeiten in den nächsten 7 Tagen</p>
                        )}
                    </div>

                    {/* Notifications */}
                    {unreadNotifications.length > 0 && (
                        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                                    <Bell className="w-5 h-5 text-slate-500" />
                                    Benachrichtigungen
                                </h3>
                                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-medium rounded-full">
                                    {unreadNotifications.length}
                                </span>
                            </div>
                            <div className="space-y-2">
                                {unreadNotifications.map(notif => (
                                    <div key={notif.id} className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                                        <p className="text-sm font-medium text-slate-900">{notif.title}</p>
                                        <p className="text-xs text-slate-600 mt-1">{notif.message}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Quick Actions */}
                    <div className="bg-gradient-to-br from-brand-900 to-brand-700 p-6 rounded-xl text-white shadow-lg">
                        <h3 className="font-bold text-lg mb-2">Schnellzugriff</h3>
                        <div className="space-y-2 mt-4">
                            {hasModule('invoices-out') && <button 
                                onClick={() => onNavigate?.('outgoing')}
                                className="w-full flex items-center justify-between px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium transition-colors"
                            >
                                <span>Neue Ausgangsrechnung</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>}
                            {hasModule('ai-inbox') && <button 
                                onClick={() => onNavigate?.('inbox')}
                                className="w-full flex items-center justify-between px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium transition-colors"
                            >
                                <span>KI-Posteingang</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>}
                            {hasModule('dunning') && <button 
                                onClick={() => onNavigate?.('dunning')}
                                className="w-full flex items-center justify-between px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium transition-colors"
                            >
                                <span>Mahnwesen</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;
