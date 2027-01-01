import React, { useCallback, useEffect, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Plus, Trash2, Download, Wallet, PiggyBank } from 'lucide-react';
import { api, formatMoney, isTauri, monthKeyStr, parseMoneyToMinor, todayStr } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import type { FinanceOverview } from '@/types';
import { EmptyState, Modal, PageHeader, PastelBar, StatusPill } from '@/components/ui/Clay';
import { SubscriptionsPanel } from '@/components/SubscriptionsPanel';
import { FinanceExtrasPanel } from '@/components/FinanceExtrasPanel';

const CATEGORIES = ['Food', 'Transportation', 'Education', 'Shopping', 'Entertainment', 'Subscriptions', 'Personal', 'Salary', 'Other'];
const PIE_COLORS = ['#9B84F0', '#F2A58A', '#74C99A', '#F8CA57', '#ED8CB3', '#7CB1EE', '#B5A0F0', '#63C29F'];

export default function FinancePage() {
  const { toast } = useAppStore();
  const [monthKey, setMonthKey] = useState(monthKeyStr());
  const [fin, setFin] = useState<FinanceOverview | null>(null);
  const [txModal, setTxModal] = useState(false);
  const [budgetModal, setBudgetModal] = useState(false);
  const [savingsModal, setSavingsModal] = useState(false);

  const [txForm, setTxForm] = useState({
    account_id: '',
    tx_type: 'expense' as 'income' | 'expense' | 'transfer',
    category: 'Food',
    amount: '',
    tx_date: todayStr(),
    merchant: '',
    note: '',
    is_subscription: false,
  });

  const [budgetForm, setBudgetForm] = useState({ category: 'Food', limit: '' });
  const [savingsForm, setSavingsForm] = useState({ name: '', target: '', current: '0', target_date: '' });

  const loadFinance = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const res = await api<FinanceOverview>('get_finance_overview', { monthKey });
      setFin(res);
      if (res.accounts[0]?.id && !txForm.account_id) {
        setTxForm((p) => ({ ...p, account_id: res.accounts[0].id }));
      }
    } catch (err) {
      toast(String(err), 'error');
    }
  }, [monthKey, toast, txForm.account_id]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const sym = fin?.currency_symbol || '₹';

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const acct = txForm.account_id || fin?.accounts[0]?.id;
    if (!acct) return;
    const minor = parseMoneyToMinor(txForm.amount);
    if (minor <= 0) {
      toast('Enter a valid amount greater than 0', 'error');
      return;
    }
    try {
      await api('create_transaction', {
        input: {
          account_id: acct,
          tx_type: txForm.tx_type,
          category: txForm.category,
          amount_minor: minor,
          tx_date: txForm.tx_date,
          merchant: txForm.merchant,
          note: txForm.note,
          is_subscription: txForm.is_subscription,
        },
      });
      toast('Transaction saved!');
      setTxModal(false);
      setTxForm({ ...txForm, amount: '', merchant: '', note: '', is_subscription: false });
      await loadFinance();
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const pieData = (fin?.category_totals ?? []).map((c) => ({ name: c.category, value: c.amount_minor / 100 }));

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Personal Finance"
        subtitle="Track income, expenses, budgets, and savings goals"
        actions={
          <>
            <input type="month" value={monthKey} onChange={(e) => setMonthKey(e.target.value)} className="clay-input px-3 py-2 text-[13px] font-bold" />
            <button
              onClick={async () => {
                try {
                  const p = await api<string>('export_transactions_csv');
                  toast(`Exported CSV to ${p}`);
                } catch (err) {
                  toast(String(err), 'error');
                }
              }}
              className="clay-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-bold"
            >
              <Download size={14} /> CSV
            </button>
            <button onClick={() => setTxModal(true)} className="clay-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-bold">
              <Plus size={16} /> Add Transaction
            </button>
          </>
        }
      />

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="clay-tinted p-4" style={{ background: 'linear-gradient(160deg,#EFEAFD,#FFFFFF)' }}>
          <div className="text-[12px] font-bold text-ink-secondary">Total Balance</div>
          <div className="text-[25px] font-extrabold text-ink tabular-nums mt-1">{formatMoney(fin?.total_balance_minor ?? 0, sym)}</div>
        </div>
        <div className="clay-tinted p-4" style={{ background: 'linear-gradient(160deg,#E6F6EC,#FFFFFF)' }}>
          <div className="text-[12px] font-bold text-mint-dark">Monthly Income</div>
          <div className="text-[25px] font-extrabold text-mint-dark tabular-nums mt-1">{formatMoney(fin?.monthly_income_minor ?? 0, sym)}</div>
        </div>
        <div className="clay-tinted p-4" style={{ background: 'linear-gradient(160deg,#FCEBE3,#FFFFFF)' }}>
          <div className="text-[12px] font-bold text-peach-dark">Monthly Expenses</div>
          <div className="text-[25px] font-extrabold text-peach-dark tabular-nums mt-1">{formatMoney(fin?.monthly_expense_minor ?? 0, sym)}</div>
        </div>
        <div className="clay-tinted p-4" style={{ background: 'linear-gradient(160deg,#E8F2FE,#FFFFFF)' }}>
          <div className="text-[12px] font-bold text-sky-dark">Monthly Savings</div>
          <div className="text-[25px] font-extrabold text-sky-dark tabular-nums mt-1">{formatMoney(fin?.monthly_savings_minor ?? 0, sym)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Spending Distribution */}
        <div className="clay-card p-5">
          <h2 className="text-[16px] font-extrabold text-ink mb-2">Spending Distribution</h2>
          {pieData.length === 0 ? (
            <EmptyState icon={Wallet} color="mint" title="No expenses yet" description="Record expenses to visualize category breakdowns." />
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                    {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(val: number) => `${sym}${val.toFixed(2)}`} contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 20px rgba(74,58,112,0.16)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="space-y-1.5 mt-2">
            {(fin?.category_totals ?? []).map((c, i) => (
              <div key={c.category} className="flex items-center justify-between text-[12.5px] font-bold">
                <span className="flex items-center gap-2"><span className="w-3 h-3 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />{c.category}</span>
                <span className="tabular-nums">{formatMoney(c.amount_minor, sym)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Budgets */}
        <div className="clay-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold text-ink">Monthly Budgets</h2>
            <button onClick={() => setBudgetModal(true)} className="text-[12px] font-bold text-[#6B52D6] hover:underline">+ Set Budget</button>
          </div>
          {(!fin?.budgets || fin.budgets.length === 0) ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">No budgets set for {monthKey}.</p>
          ) : (
            fin.budgets.map((b) => {
              const pct = b.limit_minor > 0 ? Math.round((b.spent_minor * 100) / b.limit_minor) : 0;
              return (
                <div key={b.id} className="space-y-1">
                  <div className="flex justify-between text-[12.5px] font-bold">
                    <span>{b.category}</span>
                    <span className="tabular-nums">{formatMoney(b.spent_minor, sym)} / {formatMoney(b.limit_minor, sym)}</span>
                  </div>
                  <PastelBar value={Math.min(100, pct)} color={pct > 100 ? 'peach' : pct > 80 ? 'butter' : 'mint'} />
                </div>
              );
            })
          )}
        </div>

        {/* Savings Goals */}
        <div className="clay-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold text-ink inline-flex items-center gap-1.5"><PiggyBank size={17} className="text-[#3DA56D]" /> Savings Goals</h2>
            <button onClick={() => setSavingsModal(true)} className="text-[12px] font-bold text-[#6B52D6] hover:underline">+ New Goal</button>
          </div>
          {(!fin?.savings_goals || fin.savings_goals.length === 0) ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">Create a savings target to track progress.</p>
          ) : (
            fin.savings_goals.map((sg) => {
              const pct = sg.target_minor > 0 ? Math.round((sg.current_minor * 100) / sg.target_minor) : 0;
              return (
                <div key={sg.id} className="p-3 rounded-[14px] bg-canvas-alt/60 space-y-1.5">
                  <div className="flex justify-between text-[13px] font-extrabold">
                    <span>{sg.name}</span>
                    <span className="tabular-nums">{pct}%</span>
                  </div>
                  <PastelBar value={pct} color={sg.color || 'mint'} />
                  <div className="text-[11.5px] text-ink-muted tabular-nums">
                    {formatMoney(sg.current_minor, sym)} of {formatMoney(sg.target_minor, sym)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Transaction History */}
      <div className="clay-card p-5 overflow-x-auto">
        <h2 className="text-[16px] font-extrabold text-ink mb-3">Transactions</h2>
        {(!fin?.transactions || fin.transactions.length === 0) ? (
          <p className="text-[13px] text-ink-muted py-6 text-center">No transactions logged yet. Click &ldquo;Add Transaction&rdquo; to start.</p>
        ) : (
          <table className="w-full min-w-[600px] text-[13px]">
            <thead>
              <tr className="text-left text-[11.5px] font-bold text-ink-muted">
                <th className="pb-2">Date</th>
                <th className="pb-2">Description</th>
                <th className="pb-2">Category</th>
                <th className="pb-2 text-right">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(60,48,92,0.06)]">
              {fin.transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-2.5 text-ink-muted font-semibold tabular-nums">{tx.tx_date}</td>
                  <td className="py-2.5 font-bold text-ink">
                    {tx.merchant || tx.note || tx.category}
                    {tx.is_subscription && <StatusPill color="lavender" className="ml-2">Sub</StatusPill>}
                  </td>
                  <td className="py-2.5"><StatusPill color={tx.tx_type === 'income' ? 'mint' : 'peach'}>{tx.category}</StatusPill></td>
                  <td className={`py-2.5 text-right font-extrabold tabular-nums ${tx.tx_type === 'income' ? 'text-mint-dark' : 'text-peach-dark'}`}>
                    {tx.tx_type === 'income' ? '+' : '-'}{formatMoney(tx.amount_minor, sym)}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={async () => {
                        await api('delete_transaction', { id: tx.id });
                        await loadFinance();
                      }}
                      className="text-ink-muted hover:text-[#A32D27]"
                      aria-label="Delete transaction"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Recurring Bills & Subscriptions */}
      <SubscriptionsPanel
        accountId={fin?.accounts[0]?.id}
        currencySymbol={sym}
        onLoggedPayment={() => void loadFinance()}
      />

      {/* Quick Expense Chips, Impulse Wishlist & Split IOUs */}
      <FinanceExtrasPanel
        accountId={fin?.accounts[0]?.id}
        currencySymbol={sym}
        onLoggedExpense={() => void loadFinance()}
      />

      {/* Add Transaction Modal */}
      <Modal open={txModal} onClose={() => setTxModal(false)} title="Record Transaction">
        <form onSubmit={handleCreateTx} className="space-y-3.5">
          <div className="flex gap-2">
            {(['expense', 'income', 'transfer'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTxForm({ ...txForm, tx_type: t })} className={`px-4 py-1.5 rounded-full text-[12.5px] font-bold capitalize ${txForm.tx_type === t ? 'clay-btn-primary' : 'clay-btn-secondary'}`}>
                {t}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Amount ({sym})</label>
              <input required value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} placeholder="0.00" className="clay-input w-full px-3.5 py-2 text-[14px] font-mono" />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Date</label>
              <input type="date" required value={txForm.tx_date} onChange={(e) => setTxForm({ ...txForm, tx_date: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Category</label>
              <select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-ink-secondary mb-1">Merchant / Note</label>
              <input value={txForm.merchant} onChange={(e) => setTxForm({ ...txForm, merchant: e.target.value })} placeholder="e.g., Grocery store" className="clay-input w-full px-3 py-2 text-[13px]" />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-[12.5px] font-bold text-ink-secondary">
            <input type="checkbox" checked={txForm.is_subscription} onChange={(e) => setTxForm({ ...txForm, is_subscription: e.target.checked })} className="accent-[#6B52D6]" />
            Recurring subscription
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTxModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save</button>
          </div>
        </form>
      </Modal>

      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title={`Set Budget (${monthKey})`}>
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            await api('upsert_budget', { category: budgetForm.category, monthKey, limitMinor: parseMoneyToMinor(budgetForm.limit) });
            setBudgetModal(false);
            toast('Budget updated');
            await loadFinance();
          }}
        >
          <select value={budgetForm.category} onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })} className="clay-input w-full px-3 py-2 text-[13px]">
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input required value={budgetForm.limit} onChange={(e) => setBudgetForm({ ...budgetForm, limit: e.target.value })} placeholder={`Monthly limit (${sym})`} className="clay-input w-full px-3.5 py-2.5 text-[14px] font-mono" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBudgetModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save Budget</button>
          </div>
        </form>
      </Modal>

      <Modal open={savingsModal} onClose={() => setSavingsModal(false)} title="Create Savings Goal">
        <form
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            await api('upsert_savings_goal', {
              name: savingsForm.name,
              targetMinor: parseMoneyToMinor(savingsForm.target),
              currentMinor: parseMoneyToMinor(savingsForm.current),
              targetDate: savingsForm.target_date || null,
            });
            setSavingsModal(false);
            toast('Savings goal saved');
            await loadFinance();
          }}
        >
          <input required value={savingsForm.name} onChange={(e) => setSavingsForm({ ...savingsForm, name: e.target.value })} placeholder="e.g., Emergency Fund" className="clay-input w-full px-3.5 py-2.5 text-[14px]" />
          <div className="grid grid-cols-2 gap-3">
            <input required value={savingsForm.target} onChange={(e) => setSavingsForm({ ...savingsForm, target: e.target.value })} placeholder="Target amount" className="clay-input w-full px-3 py-2 text-[13px] font-mono" />
            <input value={savingsForm.current} onChange={(e) => setSavingsForm({ ...savingsForm, current: e.target.value })} placeholder="Saved so far" className="clay-input w-full px-3 py-2 text-[13px] font-mono" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSavingsModal(false)} className="clay-btn-secondary px-4 py-2 text-[13px] font-bold">Cancel</button>
            <button type="submit" className="clay-btn-primary px-5 py-2 text-[13px] font-bold">Save Goal</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
