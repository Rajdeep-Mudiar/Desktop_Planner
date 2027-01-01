/**
 * Offline natural-language quick-add parser (zero network calls).
 * Example: "Submit OS lab tomorrow 6pm 45m #academics high"
 */
export interface ParsedTaskInput {
  title: string;
  due_date: string | null;
  due_time: string | null;
  estimated_minutes: number | null;
  category: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent' | null;
}

function fmtLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseNaturalTask(raw: string): ParsedTaskInput {
  let text = ` ${raw.trim()} `;
  let due_date: string | null = null;
  let due_time: string | null = null;
  let estimated_minutes: number | null = null;
  let category: string | null = null;
  let priority: ParsedTaskInput['priority'] = null;

  const now = new Date();

  // #tag / #category
  const hashMatch = /(?:^|\s)#([a-zA-Z0-9_-]+)/.exec(text);
  if (hashMatch) {
    const rawCat = hashMatch[1];
    category = rawCat.charAt(0).toUpperCase() + rawCat.slice(1);
    text = text.replace(hashMatch[0], ' ');
  }

  // Priority keywords
  const prioMatch = /(?:^|\s)(urgent|p1|high|p2|medium|med|low|p3|p4)(?=\s|$)/i.exec(text);
  if (prioMatch) {
    const tok = prioMatch[1].toLowerCase();
    if (tok === 'urgent' || tok === 'p1') priority = 'urgent';
    else if (tok === 'high' || tok === 'p2') priority = 'high';
    else if (tok === 'medium' || tok === 'med' || tok === 'p3') priority = 'medium';
    else if (tok === 'low' || tok === 'p4') priority = 'low';
    text = text.replace(prioMatch[0], ' ');
  }

  // Duration: 45m, 2h, 1.5h, 90min
  const durMatch = /(?:^|\s)(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)(?=\s|$)/i.exec(text);
  if (durMatch) {
    const num = parseFloat(durMatch[1]);
    const unit = durMatch[2].toLowerCase();
    const mins = unit.startsWith('h') ? Math.round(num * 60) : Math.round(num);
    if (mins > 0 && mins <= 1440) {
      estimated_minutes = mins;
      text = text.replace(durMatch[0], ' ');
    }
  }

  // Time: 6pm, 6:30pm, 18:00, 9:15 am
  const timeMatch = /(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?=\s|$)/i.exec(text);
  if (timeMatch && (timeMatch[2] || timeMatch[3])) {
    let h = parseInt(timeMatch[1], 10);
    const m = parseInt(timeMatch[2] || '0', 10);
    const mer = (timeMatch[3] || '').toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      due_time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      text = text.replace(timeMatch[0], ' ');
    }
  }

  // Dates: today, tomorrow, next week, weekday names, YYYY-MM-DD
  const ymdMatch = /(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/.exec(text);
  if (ymdMatch) {
    due_date = ymdMatch[1];
    text = text.replace(ymdMatch[0], ' ');
  } else if (/(?:^|\s)today(?=\s|$)/i.test(text)) {
    due_date = fmtLocal(now);
    text = text.replace(/(?:^|\s)today(?=\s|$)/i, ' ');
  } else if (/(?:^|\s)(tomorrow|tmr|tmrw)(?=\s|$)/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    due_date = fmtLocal(d);
    text = text.replace(/(?:^|\s)(tomorrow|tmr|tmrw)(?=\s|$)/i, ' ');
  } else if (/(?:^|\s)next\s+week(?=\s|$)/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 7);
    due_date = fmtLocal(d);
    text = text.replace(/(?:^|\s)next\s+week(?=\s|$)/i, ' ');
  } else {
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const wdMatch = /(?:^|\s)(?:on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)(?=\s|$)/i.exec(text);
    if (wdMatch) {
      const tok = wdMatch[1].toLowerCase().slice(0, 3);
      const targetIdx = weekdays.findIndex((w) => w.startsWith(tok));
      if (targetIdx >= 0) {
        const d = new Date(now);
        let diff = (targetIdx - d.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        d.setDate(d.getDate() + diff);
        due_date = fmtLocal(d);
        text = text.replace(wdMatch[0], ' ');
      }
    }
  }

  return {
    title: text.replace(/\s+/g, ' ').trim() || raw.trim(),
    due_date,
    due_time,
    estimated_minutes,
    category,
    priority,
  };
}
