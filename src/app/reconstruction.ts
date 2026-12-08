import { deviceEntry } from './deviceCatalog';
import { h } from './dom';
import { t } from './i18n';
import type { ToyId } from './toys';

const ARTIFACTS = ['shell', 'lcd', 'audio', 'video', 'board'] as const;
type Status = 'documented' | 'partial' | 'needed';
type Checklist = readonly [Status, Status, Status, Status, Status];

// Status describes the physical reference material, independently of playable software.
const CHECKLISTS: Partial<Record<ToyId, Checklist>> = {
  alibaba: ['documented', 'needed', 'needed', 'needed', 'needed'],
  taksun: ['documented', 'partial', 'needed', 'needed', 'needed'],
  fm38: ['documented', 'partial', 'needed', 'needed', 'needed'],
  prince118: ['documented', 'partial', 'needed', 'partial', 'needed'],
  minibrick: ['documented', 'partial', 'partial', 'needed', 'needed'],
  clock99: ['documented', 'partial', 'needed', 'needed', 'needed'],
  mario: ['documented', 'partial', 'documented', 'partial', 'needed'],
  seabattle: ['documented', 'partial', 'needed', 'partial', 'needed'],
  tank168: ['documented', 'partial', 'needed', 'needed', 'needed'],
  e88: ['partial', 'partial', 'needed', 'needed', 'needed'],
  e23: ['partial', 'partial', 'needed', 'needed', 'needed'],
  'apollo-b0202': ['partial', 'partial', 'needed', 'needed', 'needed'],
  'apollo-b0302': ['partial', 'documented', 'needed', 'needed', 'needed'],
};

export function reconstructionCard(toy: ToyId): HTMLElement | null {
  const readiness = deviceEntry(toy).readiness;
  if (readiness === 'playable' && toy !== 'clock99') return null;
  const statuses = CHECKLISTS[toy] ?? ARTIFACTS.map(() => 'needed' as const);
  const rows = ARTIFACTS.map((artifact, i) => {
    const status = statuses[i] ?? 'needed';
    return h('div', {}, h('dt', {}, t(`ref.${artifact}`)), h('dd', { 'data-status': status }, t(`ref.${status}`)));
  });
  return h('section', { class: 'side__sec reconstruction', 'aria-label': t('ref.title') },
    h('h4', { class: 'side__h' }, t('ref.title')),
    h('dl', {}, ...rows),
    h('details', {}, h('summary', {}, t('ref.help')),
      h('ol', {}, ...(['photos', 'segments', 'recording', 'submission'] as const).map(step => h('li', {}, t(`ref.guide.${step}`)))),
      h('a', { href: 'https://github.com/grayhex/ApolloBrickGames/blob/f879474/docs/video-observations.md' }, t('ref.method')),
      ' · ',
      h('a', { href: 'https://github.com/grayhex/ApolloBrickGames/issues/new' }, t('ref.submit'))));
}
