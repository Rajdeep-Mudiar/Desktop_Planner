import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  Circle,
  FileKey2,
  Lightbulb,
  Plane,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
  Utensils,
} from 'lucide-react';
import { api, formatMoney, parseMoneyToMinor, todayStr } from '@/services/api';
import {
  useSyncedList,
  uid,
  type GroceryItem,
  type IdeaItem,
  type MealPlanItem,
  type PersonEntry,
  type TripPlan,
  type VaultDocument,
  type VisionPin,
} from '@/services/extraStore';
import { useAppStore } from '@/stores/appStore';
import { PASTEL_STYLES, type PastelColor } from '@/types';
import { PageHeader, SegmentedControl, StatusPill, formatDisplayDate } from '@/components/ui/Clay';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function LifeHubPage() {
  const { settings, toast } = useAppStore();
  const location = useLocation();
  const sym = settings.currency_symbol || '₹';
  const [tab, setTab] = useState<'ideas' | 'meals' | 'trips' | 'people' | 'vault' | 'vision'>('ideas');

  useEffect(() => {
    const paramTab = new URLSearchParams(location.search).get('tab');
    if (paramTab && ['ideas', 'meals', 'trips', 'people', 'vault', 'vision'].includes(paramTab)) {
      setTab(paramTab as typeof tab);
    }
  }, [location.search]);

  const [ideas, saveIdeas] = useSyncedList<IdeaItem>('ext_ideas_json', []);
  const [ideaInput, setIdeaInput] = useState('');

  const [meals, saveMeals] = useSyncedList<MealPlanItem>('ext_meals_json', []);
  const [groceries, saveGroceries] = useSyncedList<GroceryItem>('ext_groceries_json', []);
  const [mealDraft, setMealDraft] = useState({ day: 'Mon', slot: 'Lunch' as MealPlanItem['slot'], meal: '', ingredients: '' });
  const [grocInput, setGrocInput] = useState('');

  const [trips, saveTrips] = useSyncedList<TripPlan>('ext_trips_json', []);
  const [tripDraft, setTripDraft] = useState({ name: '', dates: '', budget: '' });
  const [packDrafts, setPackDrafts] = useState<Record<string, string>>({});

  const [people, savePeople] = useSyncedList<PersonEntry>('ext_people_json', []);
  const [personDraft, setPersonDraft] = useState({ name: '', relation: 'Friend', birthday: '', gifts: '' });

  const [docs, saveDocs] = useSyncedList<VaultDocument>('ext_vault_docs_json', []);
  const [docDraft, setDocDraft] = useState({ title: '', doc_type: 'Warranty', expiry_date: todayStr(), ref_note: '' });

  const [pins, savePins] = useSyncedList<VisionPin>('ext_vision_pins_json', []);
  const [pinDraft, setPinDraft] = useState({ title: '', quote: '', color: 'lavender' as PastelColor });

  const today = todayStr();

  const convertIdeaToTask = async (idea: IdeaItem) => {
    try {
      await api('create_task', {
        input: { title: idea.text, priority: 'medium', category: 'Personal', due_date: today, status: 'todo' },
      });
      await saveIdeas(ideas.filter((x) => x.id !== idea.id));
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      toast('Converted idea to task!');
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  const convertIdeaToNote = async (idea: IdeaItem) => {
    try {
      await api('upsert_note', { title: idea.text.slice(0, 60), content: idea.text });
      await saveIdeas(ideas.filter((x) => x.id !== idea.id));
      window.dispatchEvent(new CustomEvent('lifeos-data-changed'));
      toast('Converted idea to note!');
    } catch (err) {
      toast(String(err), 'error');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-[1440px] mx-auto">
      <PageHeader
        title="Life Hub"
        subtitle="Idea inbox, meals & groceries, trips, birthdays, warranties & vision board"
      />

      <div className="overflow-x-auto no-scrollbar pr-4 sm:pr-0">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: 'ideas', label: 'Ideas', icon: Lightbulb, count: ideas.length },
            { id: 'meals', label: 'Meals', icon: Utensils },
            { id: 'trips', label: 'Trips', icon: Plane, count: trips.length },
            { id: 'people', label: 'People', icon: Users, count: people.length },
            { id: 'vault', label: 'Vault', icon: FileKey2, count: docs.length },
            { id: 'vision', label: 'Vision', icon: Sparkles, count: pins.length },
          ]}
        />
      </div>

      {/* Idea Inbox */}
      {tab === 'ideas' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ideaInput.trim()) return;
              await saveIdeas([{ id: uid('idea'), text: ideaInput.trim(), created_at: today }, ...ideas]);
              setIdeaInput('');
              toast('Idea captured!');
            }}
          >
            <input value={ideaInput} onChange={(e) => setIdeaInput(e.target.value)} placeholder="Dump any idea quickly..." className="clay-input flex-1 h-10 px-3.5 text-[13.5px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[13px] font-bold inline-flex items-center gap-1">
              <Plus size={15} /> Capture
            </button>
          </form>

          {ideas.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-6 text-center">Zero-friction brain dump — triage later into a Task, Note, or Archive.</p>
          ) : (
            <div className="space-y-2">
              {ideas.map((idea) => (
                <div key={idea.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-bold text-ink">{idea.text}</div>
                    <div className="text-[10.5px] text-ink-muted">{formatDisplayDate(idea.created_at)}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => void convertIdeaToTask(idea)} className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold">→ Task</button>
                    <button type="button" onClick={() => void convertIdeaToNote(idea)} className="clay-btn-secondary px-2.5 py-1 text-[11px] font-bold">→ Note</button>
                    <button type="button" onClick={() => void saveIdeas(ideas.filter((x) => x.id !== idea.id))} className="text-ink-muted hover:text-[#A32D27] p-1" aria-label="Archive idea">
                      <Archive size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Meal Planner & Grocery List */}
      {tab === 'meals' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="clay-card p-4 sm:p-5 lg:col-span-2 space-y-3">
            <h3 className="text-[15.5px] font-extrabold text-ink">Weekly Meal Planner</h3>
            <form
              className="grid grid-cols-2 sm:grid-cols-[0.7fr_0.8fr_1.2fr_1.2fr_auto] gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!mealDraft.meal.trim()) return;
                await saveMeals([...meals, { id: uid('ml'), ...mealDraft, meal: mealDraft.meal.trim(), ingredients: mealDraft.ingredients.trim() }]);
                setMealDraft({ ...mealDraft, meal: '', ingredients: '' });
                toast('Meal added!');
              }}
            >
              <select value={mealDraft.day} onChange={(e) => setMealDraft({ ...mealDraft, day: e.target.value })} className="clay-input h-9 px-2 text-[12px] font-bold">
                {DAYS.map((d) => <option key={d}>{d}</option>)}
              </select>
              <select value={mealDraft.slot} onChange={(e) => setMealDraft({ ...mealDraft, slot: e.target.value as MealPlanItem['slot'] })} className="clay-input h-9 px-2 text-[12px] font-bold">
                <option>Breakfast</option>
                <option>Lunch</option>
                <option>Dinner</option>
              </select>
              <input value={mealDraft.meal} onChange={(e) => setMealDraft({ ...mealDraft, meal: e.target.value })} placeholder="Meal name" className="clay-input h-9 px-2.5 text-[12px]" />
              <input value={mealDraft.ingredients} onChange={(e) => setMealDraft({ ...mealDraft, ingredients: e.target.value })} placeholder="Ingredients (comma)" className="clay-input h-9 px-2.5 text-[12px]" />
              <button type="submit" className="clay-btn-primary h-9 px-3 text-[12px] font-bold col-span-2 sm:col-span-1">Add</button>
            </form>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {meals.map((m) => (
                <div key={m.id} className="p-2.5 rounded-[12px] bg-canvas-alt/65 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div className="min-w-0">
                    <span className="font-extrabold text-lavender-dark mr-2">{m.day} {m.slot}</span>
                    <span className="font-bold text-ink">{m.meal}</span>
                    {m.ingredients && <span className="text-[11px] text-ink-muted ml-2">({m.ingredients})</span>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.ingredients && (
                      <button
                        type="button"
                        onClick={async () => {
                          const add = m.ingredients.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ id: uid('gr'), name, checked: false }));
                          await saveGroceries([...groceries, ...add]);
                          toast(`Added ${add.length} ingredients to groceries!`);
                        }}
                        className="clay-btn-secondary px-2 py-0.5 text-[10.5px] font-bold"
                      >
                        + Grocery
                      </button>
                    )}
                    <button type="button" onClick={() => void saveMeals(meals.filter((x) => x.id !== m.id))} className="text-ink-muted hover:text-[#A32D27]">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="clay-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShoppingBag size={16} className="text-mint-dark" />
              <h3 className="text-[15.5px] font-extrabold text-ink">Grocery List</h3>
            </div>
            <form
              className="flex gap-1.5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!grocInput.trim()) return;
                await saveGroceries([...groceries, { id: uid('gr'), name: grocInput.trim(), checked: false }]);
                setGrocInput('');
              }}
            >
              <input value={grocInput} onChange={(e) => setGrocInput(e.target.value)} placeholder="Add item..." className="clay-input flex-1 h-9 px-3 text-[12.5px]" />
              <button type="submit" className="clay-btn-primary h-9 px-3 text-[12px] font-bold"><Plus size={14} /></button>
            </form>
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {groceries.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-2 py-1">
                  <button
                    type="button"
                    onClick={() => void saveGroceries(groceries.map((x) => (x.id === g.id ? { ...x, checked: !x.checked } : x)))}
                    className="inline-flex items-center gap-2 text-[12.5px] font-bold text-left min-w-0"
                  >
                    {g.checked ? <CheckCircle2 size={15} className="text-mint-dark shrink-0" /> : <Circle size={15} className="text-ink-muted shrink-0" />}
                    <span className={`truncate ${g.checked ? 'line-through text-ink-muted' : 'text-ink'}`}>{g.name}</span>
                  </button>
                  <button type="button" onClick={() => void saveGroceries(groceries.filter((x) => x.id !== g.id))} className="text-ink-muted hover:text-[#A32D27]">
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Trips & Packing Lists */}
      {tab === 'trips' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_0.8fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!tripDraft.name.trim()) return;
              await saveTrips([
                {
                  id: uid('tr'),
                  name: tripDraft.name.trim(),
                  dates: tripDraft.dates.trim(),
                  budget_minor: parseMoneyToMinor(tripDraft.budget || '0'),
                  spent_minor: 0,
                  itinerary: '',
                  packing: [
                    { id: uid('pk'), item: 'Charger & powerbank', packed: false },
                    { id: uid('pk'), item: 'ID card & tickets', packed: false },
                  ],
                },
                ...trips,
              ]);
              setTripDraft({ name: '', dates: '', budget: '' });
              toast('Trip planned!');
            }}
          >
            <input required value={tripDraft.name} onChange={(e) => setTripDraft({ ...tripDraft, name: e.target.value })} placeholder="Trip name (e.g., Goa Weekend)" className="clay-input h-10 px-3 text-[13px]" />
            <input value={tripDraft.dates} onChange={(e) => setTripDraft({ ...tripDraft, dates: e.target.value })} placeholder="Dates (e.g., Feb 14–16)" className="clay-input h-10 px-3 text-[13px]" />
            <input type="number" value={tripDraft.budget} onChange={(e) => setTripDraft({ ...tripDraft, budget: e.target.value })} placeholder={`Budget (${sym})`} className="clay-input h-10 px-3 text-[13px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold">Add Trip</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {trips.map((tr) => (
              <div key={tr.id} className="p-4 rounded-[16px] bg-canvas-alt/65 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14.5px] font-extrabold text-ink">{tr.name}</div>
                    <div className="text-[11.5px] text-ink-muted">{tr.dates} · Budget {formatMoney(tr.budget_minor, sym)}</div>
                  </div>
                  <button type="button" onClick={() => void saveTrips(trips.filter((x) => x.id !== tr.id))} className="text-ink-muted hover:text-[#A32D27]">
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="space-y-1">
                  {tr.packing.map((pk) => (
                    <button
                      key={pk.id}
                      type="button"
                      onClick={() => void saveTrips(trips.map((x) => (x.id === tr.id ? { ...x, packing: x.packing.map((i) => (i.id === pk.id ? { ...i, packed: !i.packed } : i)) } : x)))}
                      className="flex items-center gap-2 text-[12px] font-semibold w-full text-left"
                    >
                      {pk.packed ? <CheckCircle2 size={14} className="text-mint-dark" /> : <Circle size={14} className="text-ink-muted" />}
                      <span className={pk.packed ? 'line-through text-ink-muted' : 'text-ink'}>{pk.item}</span>
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={packDrafts[tr.id] || ''}
                    onChange={(e) => setPackDrafts((p) => ({ ...p, [tr.id]: e.target.value }))}
                    placeholder="Add packing item..."
                    className="clay-input flex-1 h-8 px-2.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const val = (packDrafts[tr.id] || '').trim();
                      if (!val) return;
                      await saveTrips(trips.map((x) => (x.id === tr.id ? { ...x, packing: [...x.packing, { id: uid('pk'), item: val, packed: false }] } : x)));
                      setPackDrafts((p) => ({ ...p, [tr.id]: '' }));
                    }}
                    className="clay-btn-secondary h-8 px-2.5 text-[11.5px] font-bold"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* People & Birthdays Lite */}
      {tab === 'people' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr_0.9fr_1.2fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!personDraft.name.trim()) return;
              await savePeople([{ id: uid('ppl'), ...personDraft, name: personDraft.name.trim(), last_contact: today }, ...people]);
              setPersonDraft({ name: '', relation: 'Friend', birthday: '', gifts: '' });
              toast('Saved to People!');
            }}
          >
            <input required value={personDraft.name} onChange={(e) => setPersonDraft({ ...personDraft, name: e.target.value })} placeholder="Name" className="clay-input h-10 px-3 text-[13px]" />
            <input value={personDraft.relation} onChange={(e) => setPersonDraft({ ...personDraft, relation: e.target.value })} placeholder="Friend / Mentor" className="clay-input h-10 px-3 text-[13px]" />
            <input type="date" value={personDraft.birthday} onChange={(e) => setPersonDraft({ ...personDraft, birthday: e.target.value })} className="clay-input h-10 px-2.5 text-[12.5px]" />
            <input value={personDraft.gifts} onChange={(e) => setPersonDraft({ ...personDraft, gifts: e.target.value })} placeholder="Gift ideas / notes" className="clay-input h-10 px-3 text-[13px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold">Add</button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {people.map((p) => (
              <div key={p.id} className="p-3.5 rounded-[14px] bg-canvas-alt/65 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[13.5px] font-extrabold text-ink">{p.name}</div>
                    <StatusPill color="blush" className="text-[10px]">{p.relation}</StatusPill>
                  </div>
                  <button type="button" onClick={() => void savePeople(people.filter((x) => x.id !== p.id))} className="text-ink-muted hover:text-[#A32D27]">
                    <Trash2 size={12} />
                  </button>
                </div>
                {p.birthday && <div className="text-[11.5px] text-ink-secondary">Birthday: {formatDisplayDate(p.birthday)}</div>}
                {p.gifts && <div className="text-[11.5px] text-ink-muted">Ideas: {p.gifts}</div>}
                <button
                  type="button"
                  onClick={() => {
                    void savePeople(people.map((x) => (x.id === p.id ? { ...x, last_contact: today } : x)));
                    toast(`Checked in with ${p.name}!`);
                  }}
                  className="clay-btn-secondary px-2.5 py-1 text-[10.5px] font-bold"
                >
                  Last spoke: {p.last_contact ? formatDisplayDate(p.last_contact) : '—'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Document & Warranty Vault */}
      {tab === 'vault' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.3fr_0.9fr_0.9fr_1fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!docDraft.title.trim()) return;
              await saveDocs([{ id: uid('doc'), ...docDraft, title: docDraft.title.trim() }, ...docs]);
              setDocDraft({ title: '', doc_type: 'Warranty', expiry_date: today, ref_note: '' });
              toast('Saved to Vault!');
            }}
          >
            <input required value={docDraft.title} onChange={(e) => setDocDraft({ ...docDraft, title: e.target.value })} placeholder="Document / Item" className="clay-input h-10 px-3 text-[13px]" />
            <select value={docDraft.doc_type} onChange={(e) => setDocDraft({ ...docDraft, doc_type: e.target.value })} className="clay-input h-10 px-2.5 text-[12.5px] font-bold">
              <option>Warranty</option>
              <option>ID Renewal</option>
              <option>Insurance</option>
              <option>Prescription</option>
            </select>
            <input type="date" required value={docDraft.expiry_date} onChange={(e) => setDocDraft({ ...docDraft, expiry_date: e.target.value })} className="clay-input h-10 px-2.5 text-[12.5px]" />
            <input value={docDraft.ref_note} onChange={(e) => setDocDraft({ ...docDraft, ref_note: e.target.value })} placeholder="Note (optional)" className="clay-input h-10 px-3 text-[13px]" />
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold">Save</button>
          </form>
          <div className="space-y-2">
            {docs.map((d) => {
              const diff = Math.round((new Date(d.expiry_date).getTime() - new Date(today).getTime()) / 86400000);
              return (
                <div key={d.id} className="p-3 rounded-[14px] bg-canvas-alt/65 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-extrabold text-ink truncate">{d.title}</span>
                      <StatusPill color="sky" className="text-[10px]">{d.doc_type}</StatusPill>
                      <StatusPill color={diff <= 30 ? 'peach' : 'mint'} className="text-[10px]">
                        {diff < 0 ? 'Expired' : `${diff}d left`}
                      </StatusPill>
                    </div>
                    <div className="text-[11px] text-ink-muted">Expires {formatDisplayDate(d.expiry_date)}{d.ref_note ? ` · ${d.ref_note}` : ''}</div>
                  </div>
                  <button type="button" onClick={() => void saveDocs(docs.filter((x) => x.id !== d.id))} className="text-ink-muted hover:text-[#A32D27] p-1">
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Visual Vision Board */}
      {tab === 'vision' && (
        <div className="clay-card p-4 sm:p-5 space-y-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1.2fr_1.5fr_0.8fr_auto] gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pinDraft.title.trim()) return;
              await savePins([{ id: uid('vp'), ...pinDraft, title: pinDraft.title.trim(), quote: pinDraft.quote.trim() }, ...pins]);
              setPinDraft({ title: '', quote: '', color: 'lavender' });
              toast('Pinned to Vision Board!');
            }}
          >
            <input required value={pinDraft.title} onChange={(e) => setPinDraft({ ...pinDraft, title: e.target.value })} placeholder="Vision title (e.g., Crack GATE 2027)" className="clay-input h-10 px-3 text-[13px]" />
            <input value={pinDraft.quote} onChange={(e) => setPinDraft({ ...pinDraft, quote: e.target.value })} placeholder="Why this matters / inspiring quote" className="clay-input h-10 px-3 text-[13px]" />
            <select value={pinDraft.color} onChange={(e) => setPinDraft({ ...pinDraft, color: e.target.value as PastelColor })} className="clay-input h-10 px-2.5 text-[12.5px] font-bold capitalize">
              {(['lavender', 'peach', 'mint', 'butter', 'blush', 'sky'] as PastelColor[]).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="submit" className="clay-btn-primary h-10 px-4 text-[12.5px] font-bold">Pin</button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pins.map((pin) => {
              const st = PASTEL_STYLES[pin.color] || PASTEL_STYLES.lavender;
              return (
                <div key={pin.id} className="rounded-[20px] p-5 space-y-2 relative" style={{ background: `linear-gradient(145deg, ${st.tint}, #FFFFFF)`, boxShadow: 'var(--shadow-clay-tinted)' }}>
                  <button type="button" onClick={() => void savePins(pins.filter((x) => x.id !== pin.id))} className="absolute top-3 right-3 text-ink-muted hover:text-[#A32D27]" aria-label="Remove pin">
                    <Trash2 size={13} />
                  </button>
                  <div className="text-[16px] font-extrabold pr-6" style={{ color: st.text }}>{pin.title}</div>
                  {pin.quote && <p className="text-[13px] font-semibold text-ink-secondary italic">&ldquo;{pin.quote}&rdquo;</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
