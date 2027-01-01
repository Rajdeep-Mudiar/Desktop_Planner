import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, isTauri } from '@/services/api';
import { useAppStore } from '@/stores/appStore';
import { getActiveHub } from '@/components/ui/navigation';
import { SegmentedControl } from '@/components/ui/Clay';

interface HubCounts {
  openTasks: number;
  activeGoals: number;
  activeProjects: number;
  habits: number;
  notes: number;
}

const EMPTY_COUNTS: HubCounts = {
  openTasks: 0,
  activeGoals: 0,
  activeProjects: 0,
  habits: 0,
  notes: 0,
};

export function HubTabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const gamificationEnabled = useAppStore((s) => s.settings.gamification_enabled !== 'false');
  const [counts, setCounts] = useState<HubCounts>(EMPTY_COUNTS);

  const hub = getActiveHub(location.pathname);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const refresh = async () => {
      try {
        const [tasks, goals, projects, habits, notes] = await Promise.all([
          api<Array<{ status: string }>>('list_tasks').catch(() => []),
          api<Array<{ status?: string }>>('list_goals').catch(() => []),
          api<Array<{ status?: string }>>('list_projects').catch(() => []),
          api<Array<{ id: string }>>('list_habits').catch(() => []),
          api<Array<{ id: string }>>('list_notes').catch(() => []),
        ]);
        if (!active) return;
        setCounts({
          openTasks: tasks.filter((t) => t.status !== 'done').length,
          activeGoals: goals.filter((g) => g.status !== 'completed').length,
          activeProjects: projects.filter((p) => p.status !== 'completed').length,
          habits: habits.length,
          notes: notes.length,
        });
      } catch {
        // non-blocking badge count fetch
      }
    };
    void refresh();
    const onDataChanged = () => void refresh();
    window.addEventListener('lifeos-data-changed', onDataChanged);
    return () => {
      active = false;
      window.removeEventListener('lifeos-data-changed', onDataChanged);
    };
  }, [hub?.id]);

  if (!hub || hub.tabs.length === 0) return null;

  const visibleTabs = hub.tabs.filter(
    (t) => t.to !== '/achievements' || gamificationEnabled,
  );
  const activeTab =
    visibleTabs.find((t) => t.to === location.pathname) || visibleTabs[0];

  if (!activeTab) return null;

  return (
    <div className="max-w-[1440px] mx-auto mb-3 sm:mb-4 overflow-x-auto no-scrollbar pr-4 sm:pr-0">
      <SegmentedControl
        value={activeTab.id}
        onChange={(id) => {
          const target = visibleTabs.find((t) => t.id === id);
          if (target) navigate(target.to);
        }}
        options={visibleTabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon,
          count: tab.countKey && counts[tab.countKey] > 0 ? counts[tab.countKey] : undefined,
        }))}
      />
    </div>
  );
}
