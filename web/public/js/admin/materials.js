import { go } from '../ui.js?v=b26a450b';
import { SKELETON } from './kit.js?v=42739c4e';
import { mountCourses } from './courses.js?v=9621d5bf';
import { mountProblems } from './probs.js?v=98a2cd9c';
import { mountSets } from './sets.js?v=1f2a8b78';

export const MATERIALS_TABS = [
  { key: 'courses', label: '📘 Khóa học của tôi', title: 'Khóa học của tôi', crumb: 'Học liệu giảng dạy › Khóa học của tôi' },
  { key: 'sets', label: '🗂️ Khối bài tập', title: 'Khối bài tập', crumb: 'Học liệu giảng dạy › Khối bài tập' },
  { key: 'probs', label: '📝 Ngân hàng bài tập', title: 'Ngân hàng bài tập', crumb: 'Học liệu giảng dạy › Ngân hàng bài tập' },
];

export function resolveMaterialsTab(input) {
  let raw = '';
  if (!input) {
    raw = '';
  } else if (typeof input === 'string') {
    if (input.includes('=')) {
      const qs = input.includes('?') ? input.slice(input.indexOf('?') + 1) : input;
      raw = new URLSearchParams(qs).get('tab') || '';
    } else {
      raw = input.trim();
    }
  } else if (typeof input.get === 'function') {
    raw = input.get('tab') || '';
  } else if (typeof input === 'object' && input.tab) {
    raw = String(input.tab);
  }
  return raw === 'sets' || raw === 'probs' ? raw : 'courses';
}

export function buildMaterialsHash(tab = 'courses', extraParams = {}) {
  const cleanTab = resolveMaterialsTab(tab);
  const params = new URLSearchParams();
  params.set('tab', cleanTab);
  if (extraParams && typeof extraParams === 'object') {
    for (const [k, v] of Object.entries(extraParams)) {
      if (k === 'tab' || v === undefined || v === null || v === '' || v === 'all') continue;
      params.set(k, String(v));
    }
  }
  return `#/materials?${params.toString()}`;
}

export function materialsTabsMarkup(activeTab = 'courses') {
  const tab = resolveMaterialsTab(activeTab);
  return `<div class="seg" role="tablist" aria-label="Học liệu giảng dạy" data-materials-tabs style="align-self:flex-start">${MATERIALS_TABS.map(
    (t) =>
      `<button type="button" role="tab" class="${t.key === tab ? 'on' : ''}" data-mat-tab="${t.key}" aria-selected="${t.key === tab}">${t.label}</button>`,
  ).join('')}</div>`;
}

export async function render(ctx) {
  const tab = resolveMaterialsTab(ctx.query);
  const tabMeta = MATERIALS_TABS.find((t) => t.key === tab) || MATERIALS_TABS[0];
  const hintMap = {
    courses: 'Gom nhiều khối bài tập thành lộ trình học tập riêng và gắn trực tiếp vào các lớp của bạn.',
    sets: 'Chia bài tập theo chương hoặc tuần, cài thời gian mở và hạn nộp cho sinh viên.',
    probs: 'Soạn đề riêng (ẩn test & lời giải với giảng viên khác) hoặc lấy đề có sẵn từ Thư viện chung.',
  };

  ctx.page.innerHTML = `
    <div class="materials-deck">
      ${materialsTabsMarkup(tab)}
      <span class="materials-deck-hint">${hintMap[tab] || ''}</span>
    </div>
    <div data-materials-body style="display:flex;flex-direction:column;gap:20px">${SKELETON}</div>`;

  ctx.page.querySelector('[data-materials-tabs]')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mat-tab]');
    if (!btn) return;
    const nextTab = resolveMaterialsTab(btn.dataset.matTab);
    if (nextTab === tab) return;
    go(buildMaterialsHash(nextTab));
  });

  const bodyEl = ctx.page.querySelector('[data-materials-body]');
  const subCtx = { ...ctx, page: bodyEl, materialsTab: tab };
  const opts = { crumb: tabMeta.crumb, title: tabMeta.title, embedded: true };

  if (tab === 'sets') return (await mountSets(subCtx, opts)) || null;
  if (tab === 'probs') return (await mountProblems(subCtx, opts)) || null;
  return (await mountCourses(subCtx, opts)) || null;
}

export const mount = render;
