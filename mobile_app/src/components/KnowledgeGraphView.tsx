import React, { useMemo, useState } from 'react';
import { Network } from 'lucide-react';
import type { NoteItem } from '@/types';
import { CompactEmptyState, StatusPill } from '@/components/ui/Clay';

interface GraphEdge {
  source: string;
  target: string;
  kind: 'wikilink' | 'tag';
  label?: string;
}

export function KnowledgeGraphView({
  notes,
  selectedId,
  onSelectNote,
}: {
  notes: NoteItem[];
  selectedId: string | null;
  onSelectNote: (note: NoteItem) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { nodes, edges } = useMemo(() => {
    const visible = notes.slice(0, 48);
    const width = 640;
    const height = 420;
    const cx = width / 2;
    const cy = height / 2;
    const titleMap = new Map<string, string>();
    visible.forEach((n) => titleMap.set(n.title.trim().toLowerCase(), n.id));

    const rawEdges: GraphEdge[] = [];
    const seen = new Set<string>();
    const addEdge = (a: string, b: string, kind: 'wikilink' | 'tag', label?: string) => {
      if (a === b) return;
      const key = a < b ? `${a}|${b}|${kind}` : `${b}|${a}|${kind}`;
      if (seen.has(key)) return;
      seen.add(key);
      rawEdges.push({ source: a, target: b, kind, label });
    };

    // [[wikilink]] edges
    for (const n of visible) {
      const re = /\[\[([^\]]+)\]\]/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(n.content || '')) !== null) {
        const targetId = titleMap.get(m[1].trim().toLowerCase());
        if (targetId) addEdge(n.id, targetId, 'wikilink');
      }
    }

    // Shared tag edges
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const aTags = (visible[i].tags || []).map((t) => t.toLowerCase());
        const bTags = (visible[j].tags || []).map((t) => t.toLowerCase());
        const shared = aTags.find((t) => bTags.includes(t));
        if (shared) addEdge(visible[i].id, visible[j].id, 'tag', `#${shared}`);
      }
    }

    // Degree count for sizing & concentric ring placement
    const degree = new Map<string, number>();
    rawEdges.forEach((e) => {
      degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
      degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    });

    const sorted = [...visible].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0));
    const placed = sorted.map((n, idx) => {
      const deg = degree.get(n.id) ?? 0;
      const ring = idx === 0 && sorted.length > 4 ? 0 : idx < 7 ? 1 : idx < 20 ? 2 : 3;
      const ringRadius = ring === 0 ? 0 : ring === 1 ? 105 : ring === 2 ? 168 : 225;
      const ringItems =
        ring === 0 ? 1 : ring === 1 ? Math.min(6, sorted.length - 1) : ring === 2 ? Math.min(13, sorted.length - 7) : sorted.length - 20;
      const posInRing = ring === 0 ? 0 : ring === 1 ? idx - 1 : ring === 2 ? idx - 7 : idx - 20;
      const angle = (posInRing / Math.max(1, ringItems)) * Math.PI * 2 + ring * 0.4;
      const x = cx + Math.cos(angle) * ringRadius * 1.15;
      const y = cy + Math.sin(angle) * ringRadius * 0.8;
      return {
        note: n,
        x,
        y,
        r: Math.min(20, 10 + deg * 2.2),
        deg,
      };
    });

    return { nodes: placed, edges: rawEdges };
  }, [notes]);

  if (notes.length === 0) {
    return (
      <div className="clay-card p-6 w-full">
        <CompactEmptyState
          icon={Network}
          message="Create a few notes with [[wikilinks]] or shared tags to visualize your knowledge graph."
        />
      </div>
    );
  }

  const posMap = new Map(nodes.map((n) => [n.note.id, n]));
  const activeId = hoveredId || selectedId;
  const linkCount = edges.filter((e) => e.kind === 'wikilink').length;
  const tagEdgeCount = edges.filter((e) => e.kind === 'tag').length;

  return (
    <div className="clay-card p-4 sm:p-5 w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Network size={17} className="text-[#6B52D6]" />
          <h3 className="text-[15.5px] font-extrabold text-ink">Knowledge Graph</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <StatusPill color="lavender">{nodes.length} notes</StatusPill>
          <StatusPill color="sky">{linkCount} [[links]]</StatusPill>
          <StatusPill color="mint">{tagEdgeCount} shared tags</StatusPill>
        </div>
      </div>

      <div className="rounded-[16px] bg-canvas-alt/55 border border-[rgba(107,82,214,0.1)] overflow-hidden">
        <svg viewBox="0 0 640 420" className="w-full h-[340px] sm:h-[420px] select-none">
          {/* Edges */}
          {edges.map((e, i) => {
            const a = posMap.get(e.source);
            const b = posMap.get(e.target);
            if (!a || !b) return null;
            const highlighted = activeId && (e.source === activeId || e.target === activeId);
            return (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={e.kind === 'wikilink' ? '#6B52D6' : '#3DA56D'}
                strokeWidth={highlighted ? 2.5 : e.kind === 'wikilink' ? 1.8 : 1.2}
                strokeDasharray={e.kind === 'tag' ? '4 4' : undefined}
                opacity={!activeId ? 0.5 : highlighted ? 0.95 : 0.14}
              />
            );
          })}

          {/* Nodes */}
          {nodes.map((n) => {
            const isSelected = selectedId === n.note.id;
            const isHovered = hoveredId === n.note.id;
            const connected =
              !activeId ||
              activeId === n.note.id ||
              edges.some(
                (e) =>
                  (e.source === activeId && e.target === n.note.id) ||
                  (e.target === activeId && e.source === n.note.id),
              );
            const fill = isSelected ? '#6B52D6' : n.note.is_pinned ? '#F8CA57' : n.deg > 0 ? '#9B84F0' : '#C8BFE5';
            const shortTitle = n.note.title.length > 18 ? `${n.note.title.slice(0, 17)}…` : n.note.title;
            return (
              <g
                key={n.note.id}
                onMouseEnter={() => setHoveredId(n.note.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectNote(n.note)}
                className="cursor-pointer"
                opacity={connected ? 1 : 0.35}
              >
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={isHovered || isSelected ? n.r + 3 : n.r}
                  fill={fill}
                  stroke="#FFFFFF"
                  strokeWidth={2.5}
                />
                <text
                  x={n.x}
                  y={n.y + n.r + 13}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={isHovered || isSelected ? 800 : 700}
                  fill="#231D36"
                >
                  {shortTitle}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="text-[11.5px] text-ink-muted">
        Solid lavender lines show <code>[[wikilinks]]</code>; dashed mint lines connect notes sharing a tag. Tap any node to open it.
      </p>
    </div>
  );
}
