(() => {
  const REPO = 'Rajdeep-Mudiar/Desktop_Planner';
  const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
  const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
  const LATEST_PAGE = `https://github.com/${REPO}/releases/latest`;

  const SCREENSHOTS = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      src: 'assets/screenshots/dashboard.png',
      caption: 'Personalized Dashboard — Greeting, live clock, daily progress KPIs, Today / Tomorrow task tabs, and mini calendar.',
    },
    {
      id: 'goals',
      label: 'Goal Mountain',
      src: 'assets/screenshots/goals.png',
      caption: 'Goal Mountain — Interactive progress diorama where your explorer climbs as milestones are completed.',
    },
    {
      id: 'tasks',
      label: 'Tasks',
      src: 'assets/screenshots/tasks.png',
      caption: 'Task Manager — List & Kanban boards, smart categories, overdue rescheduling with Undo, and interactive subtasks.',
    },
    {
      id: 'calendar',
      label: 'Calendar',
      src: 'assets/screenshots/calendar.png',
      caption: 'Calendar — Month, Agenda, and Year views with clickable day drawers for managing events, tasks, and subtasks.',
    },
    {
      id: 'habits',
      label: 'Habits',
      src: 'assets/screenshots/habits.png',
      caption: 'Habit Tracker — Daily & weekly streaks, rest days, completion grids, and 28-day consistency heatmaps.',
    },
    {
      id: 'mood',
      label: 'Mood',
      src: 'assets/screenshots/mood.png',
      caption: 'Mood Tracker — Daily check-ins for mood, energy, productivity, happiness, and stress synced with Year in Pixels.',
    },
    {
      id: 'journal',
      label: 'Journal',
      src: 'assets/screenshots/journal.png',
      caption: 'Private Journal — Calm Markdown writing with Morning, Evening, and Gratitude templates kept safely on your device.',
    },
    {
      id: 'year-in-pixels',
      label: 'Year in Pixels',
      src: 'assets/screenshots/year-in-pixels.png',
      caption: 'Year in Pixels — Full 365-day interactive color grid across multiple years with click-to-edit daily records.',
    },
    {
      id: 'health',
      label: 'Health',
      src: 'assets/screenshots/health.png',
      caption: 'Health & Wellness — Water intake, sleep logs, workouts, weight tracking, and custom daily trackers.',
    },
    {
      id: 'finance',
      label: 'Finance',
      src: 'assets/screenshots/finance.png',
      caption: 'Personal Finance — Accounts, income & expenses, monthly budgets, subscriptions, and savings goals.',
    },
  ];

  // Helpers
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(0)} KB`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  }

  function parseSemver(tag) {
    if (!tag) return null;
    const match = tag.match(/v?(\d+)\.(\d+)\.(\d+)/i);
    if (!match) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function compareSemver(a, b) {
    const va = parseSemver(a) || [0, 0, 0];
    const vb = parseSemver(b) || [0, 0, 0];
    for (let i = 0; i < 3; i += 1) {
      if (va[i] !== vb[i]) return va[i] - vb[i];
    }
    return 0;
  }

  function displayVersion(tag) {
    const v = parseSemver(tag);
    return v ? `v${v.join('.')}` : tag || 'Latest';
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setHref(id, url) {
    const el = document.getElementById(id);
    if (el && url) el.setAttribute('href', url);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function findDesktopAssets(release) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const exe =
      assets.find((a) => /setup\.exe$/i.test(a.name)) ||
      assets.find((a) => /\.exe$/i.test(a.name));
    const msi = assets.find((a) => /\.msi$/i.test(a.name));
    return { exe, msi };
  }

  function findMobileAsset(release) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    return assets.find((a) => /\.apk$/i.test(a.name));
  }

  function totalAssetDownloads(assets) {
    return assets.reduce((sum, a) => sum + (a && Number.isFinite(a.download_count) ? a.download_count : 0), 0);
  }

  function updateDesktopCard(release, exe, msi) {
    const ver = displayVersion(release.tag_name);
    const dlCount = totalAssetDownloads([exe, msi].filter(Boolean));
    setText('desktop-version-pill', ver);
    setText('desktop-date', formatDate(release.published_at));
    setText('desktop-size', exe ? formatBytes(exe.size) : msi ? formatBytes(msi.size) : '—');
    setText('desktop-downloads', dlCount.toLocaleString());
    setText('hero-desktop-meta', `${ver} · Windows 10/11`);

    if (exe) {
      setHref('desktop-exe-btn', exe.browser_download_url);
      setHref('hero-desktop-btn', exe.browser_download_url);
      setText('desktop-exe-label', `Download ${ver} Installer (.exe)`);
    } else if (msi) {
      setHref('desktop-exe-btn', msi.browser_download_url);
      setHref('hero-desktop-btn', msi.browser_download_url);
      setText('desktop-exe-label', `Download ${ver} Installer (.msi)`);
    } else {
      setHref('desktop-exe-btn', release.html_url || LATEST_PAGE);
      setHref('hero-desktop-btn', release.html_url || LATEST_PAGE);
    }

    const msiLink = document.getElementById('desktop-msi-link');
    if (msiLink) {
      if (msi && exe) {
        msiLink.href = msi.browser_download_url;
        msiLink.textContent = `Download MSI (${formatBytes(msi.size)})`;
        msiLink.classList.remove('hidden');
      } else {
        msiLink.classList.add('hidden');
      }
    }
  }

  function updateMobileCard(release, apk) {
    const ver = displayVersion(release.tag_name);
    setText('mobile-version-pill', ver);
    setText('mobile-date', formatDate(release.published_at));
    setText('mobile-size', apk ? formatBytes(apk.size) : '—');
    setText('mobile-downloads', apk ? Number(apk.download_count || 0).toLocaleString() : '—');
    setText('hero-mobile-meta', `${ver} · Android APK`);

    if (apk) {
      setHref('mobile-apk-btn', apk.browser_download_url);
      setHref('hero-mobile-btn', apk.browser_download_url);
      setText('mobile-apk-label', `Download ${ver} APK`);
    } else {
      setHref('mobile-apk-btn', release.html_url || RELEASES_PAGE);
      setHref('hero-mobile-btn', release.html_url || RELEASES_PAGE);
    }
  }

  function renderReleasesFeed(releases) {
    const container = document.getElementById('releases-list');
    if (!container) return;

    const visible = releases.slice(0, 8);
    if (visible.length === 0) {
      container.innerHTML = '<div class="releases-loading">No published releases found yet.</div>';
      return;
    }

    container.innerHTML = visible
      .map((rel) => {
        const isMobile = /^mobile-/i.test(rel.tag_name || '') || (findMobileAsset(rel) && !findDesktopAssets(rel).exe);
        const ver = displayVersion(rel.tag_name);
        const { exe, msi } = findDesktopAssets(rel);
        const apk = findMobileAsset(rel);
        const badgeClass = isMobile ? 'pill-mint' : 'pill-lavender';
        const badgeLabel = isMobile ? 'Android' : 'Windows';

        const buttons = [];
        if (exe) {
          buttons.push(
            `<a class="clay-btn clay-btn-primary btn-sm" href="${escapeHtml(exe.browser_download_url)}" target="_blank" rel="noopener noreferrer">.exe (${formatBytes(exe.size)})</a>`,
          );
        }
        if (msi && !exe) {
          buttons.push(
            `<a class="clay-btn clay-btn-primary btn-sm" href="${escapeHtml(msi.browser_download_url)}" target="_blank" rel="noopener noreferrer">.msi (${formatBytes(msi.size)})</a>`,
          );
        }
        if (apk) {
          buttons.push(
            `<a class="clay-btn clay-btn-mint btn-sm" href="${escapeHtml(apk.browser_download_url)}" target="_blank" rel="noopener noreferrer">.apk (${formatBytes(apk.size)})</a>`,
          );
        }
        if (buttons.length === 0) {
          buttons.push(
            `<a class="clay-btn clay-btn-secondary btn-sm" href="${escapeHtml(rel.html_url || RELEASES_PAGE)}" target="_blank" rel="noopener noreferrer">View Release</a>`,
          );
        }

        return `
          <div class="release-row">
            <div class="release-row-info">
              <div class="release-row-title">
                <span>${escapeHtml(rel.name || rel.tag_name)}</span>
                <span class="pill pill-xs ${badgeClass}">${badgeLabel}</span>
                <span class="pill pill-xs pill-sky mono">${escapeHtml(ver)}</span>
              </div>
              <div class="release-row-meta">Published ${escapeHtml(formatDate(rel.published_at))} · Tag <code>${escapeHtml(rel.tag_name)}</code></div>
            </div>
            <div class="release-row-actions">${buttons.join('')}</div>
          </div>
        `;
      })
      .join('');
  }

  async function loadReleases() {
    const refreshBtn = document.getElementById('refresh-releases-btn');
    const fallbackNote = document.getElementById('api-fallback-note');
    if (refreshBtn) refreshBtn.classList.add('spinning');
    if (fallbackNote) fallbackNote.classList.add('hidden');

    try {
      const res = await fetch(RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const all = (await res.json()).filter((r) => r && !r.draft && !r.prerelease);

      // Latest Desktop (Windows .exe / .msi)
      const desktopCandidates = all
        .filter((r) => !/^mobile-/i.test(r.tag_name || ''))
        .map((r) => ({ release: r, ...findDesktopAssets(r) }))
        .filter((x) => x.exe || x.msi)
        .sort((a, b) => compareSemver(b.release.tag_name, a.release.tag_name));

      // Latest Mobile (Android .apk)
      const mobileCandidates = all
        .map((r) => ({ release: r, apk: findMobileAsset(r) }))
        .filter((x) => x.apk)
        .sort((a, b) => compareSemver(b.release.tag_name, a.release.tag_name));

      if (desktopCandidates.length > 0) {
        updateDesktopCard(desktopCandidates[0].release, desktopCandidates[0].exe, desktopCandidates[0].msi);
      }
      if (mobileCandidates.length > 0) {
        updateMobileCard(mobileCandidates[0].release, mobileCandidates[0].apk);
      }

      const dVer = desktopCandidates[0] ? displayVersion(desktopCandidates[0].release.tag_name) : '';
      const mVer = mobileCandidates[0] ? displayVersion(mobileCandidates[0].release.tag_name) : '';
      const summary = dVer && mVer && dVer === mVer
        ? `Latest: ${dVer} (Windows & Android)`
        : dVer && mVer
        ? `Desktop ${dVer} · Android ${mVer}`
        : dVer || mVer || 'Latest Releases Ready';

      const pill = document.getElementById('hero-status-pill');
      if (pill) {
        pill.innerHTML = `<span class="status-dot"></span>${escapeHtml(summary)}`;
      }

      renderReleasesFeed(all);
    } catch {
      if (fallbackNote) fallbackNote.classList.remove('hidden');
      setText('desktop-version-pill', 'Latest');
      setText('mobile-version-pill', 'Latest');
      setText('hero-desktop-meta', 'Open GitHub Releases');
      setText('hero-mobile-meta', 'Open GitHub Releases');
      const pill = document.getElementById('hero-status-pill');
      if (pill) pill.innerHTML = '<span class="status-dot"></span>Downloads on GitHub Releases';

      const container = document.getElementById('releases-list');
      if (container) {
        container.innerHTML = `
          <div class="releases-loading">
            Live feed temporarily unavailable.
            <a class="text-link" href="${RELEASES_PAGE}" target="_blank" rel="noopener noreferrer">Open GitHub Releases</a>
          </div>
        `;
      }
    } finally {
      if (refreshBtn) refreshBtn.classList.remove('spinning');
    }
  }

  // Interactive Screenshot Showcase & Lightbox
  let activeShotIndex = 0;

  function selectShot(index) {
    activeShotIndex = (index + SCREENSHOTS.length) % SCREENSHOTS.length;
    const shot = SCREENSHOTS[activeShotIndex];
    const img = document.getElementById('showcase-img');
    const caption = document.getElementById('showcase-caption');
    if (img) {
      img.style.opacity = '0.35';
      img.src = shot.src;
      img.alt = `LIFE OS ${shot.label} screenshot`;
      img.onload = () => {
        img.style.opacity = '1';
      };
    }
    if (caption) caption.textContent = shot.caption;

    document.querySelectorAll('.tab-pill').forEach((btn) => {
      const active = btn.dataset.shot === shot.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function updateLightbox() {
    const shot = SCREENSHOTS[activeShotIndex];
    const img = document.getElementById('lightbox-img');
    const cap = document.getElementById('lightbox-caption');
    if (img) {
      img.src = shot.src;
      img.alt = `LIFE OS ${shot.label} screenshot`;
    }
    if (cap) cap.textContent = shot.caption;
  }

  function openLightbox() {
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    updateLightbox();
    lb.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    lb.classList.add('hidden');
    document.body.style.overflow = '';
  }

  // Wire UI Events
  document.addEventListener('DOMContentLoaded', () => {
    void loadReleases();

    document.getElementById('refresh-releases-btn')?.addEventListener('click', () => {
      void loadReleases();
    });

    const installBtn = document.getElementById('toggle-install-guide');
    const installGuide = document.getElementById('android-install-guide');
    installBtn?.addEventListener('click', () => {
      if (!installGuide) return;
      const isHidden = installGuide.classList.toggle('hidden');
      installBtn.setAttribute('aria-expanded', String(!isHidden));
      installBtn.textContent = isHidden ? 'How to install APK?' : 'Hide install steps';
    });

    document.querySelectorAll('.tab-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = SCREENSHOTS.findIndex((s) => s.id === btn.dataset.shot);
        if (idx >= 0) selectShot(idx);
      });
    });

    document.getElementById('showcase-zoom-btn')?.addEventListener('click', openLightbox);
    document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
    document.getElementById('lightbox-prev')?.addEventListener('click', () => {
      selectShot(activeShotIndex - 1);
      updateLightbox();
    });
    document.getElementById('lightbox-next')?.addEventListener('click', () => {
      selectShot(activeShotIndex + 1);
      updateLightbox();
    });
    document.getElementById('lightbox')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeLightbox();
    });

    window.addEventListener('keydown', (e) => {
      const lb = document.getElementById('lightbox');
      if (!lb || lb.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') {
        selectShot(activeShotIndex - 1);
        updateLightbox();
      }
      if (e.key === 'ArrowRight') {
        selectShot(activeShotIndex + 1);
        updateLightbox();
      }
    });

    // Gentle scroll reveal
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('in-view');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08 },
      );
      document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
    } else {
      document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in-view'));
    }
  });
})();
