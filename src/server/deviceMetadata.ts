import { deviceEntry, BRAND_LABEL } from '../app/deviceCatalog';
import { TOY_IDS, TOYS, toyName, type ToyId } from '../app/toys';

const IMAGES: Record<ToyId, string> = {
  mario: 'brand/pack-mario/front.webp',
  clock99: 'brand/sticker-clock99.webp',
  seabattle: 'brand/sticker-seabattle.webp',
  tank168: 'brand/box-tank168/front.webp',
  minibrick: 'brand/minibrick-logos.png',
  alibaba: 'brand/alibaba-logos.png',
  brickgame: 'brand/brick-game-online-share.png',
  taksun: 'brand/box-taksun/front.webp',
  fm38: 'devices/fm38/body.png',
  prince118: 'devices/prince118/body.webp',
  e88: 'brand/share/e88.png',
  e23: 'brand/share/e23.png',
  'apollo-b0202': 'brand/share/apollo-b0202.png',
  'apollo-b0302': 'brand/share/apollo-b0302.png',
};

export function devicePage(url: URL): { id: ToyId | undefined; alias: boolean } {
  const alias = /^\/device\/([^/]+)\/?$/.exec(url.pathname);
  const id = alias?.[1] ?? (url.pathname === '/' ? url.searchParams.get('toy') : null);
  return { id: TOY_IDS.find(toy => toy === id), alias: alias !== null };
}

export function deviceMetadata(origin: string, id: ToyId) {
  const entry = deviceEntry(id);
  const name = toyName(TOYS[id], 'ru');
  const maker = BRAND_LABEL[entry.brand];
  const label = name.startsWith(maker) ? name : `${maker} ${name}`;
  const status = entry.readiness === 'shell' ? 'Корпус и материалы по реконструкции.'
    : entry.readiness === 'reconstructing' ? 'Интерактивная реконструкция корпуса и игр.'
    : 'Карманные игры и материалы об оригинальной модели.';
  return {
    title: `${label} — Brick Game Online`,
    description: `${label} в коллекции Brick Game Online. ${status}`,
    image: new URL(IMAGES[id], origin).href,
    imageType: IMAGES[id].endsWith('.png') ? 'image/png' : 'image/webp',
    imageAlt: label,
    url: new URL(`/device/${id}`, origin).href,
  };
}

interface RewriteElement {
  setInnerContent(value: string): void;
  setAttribute(name: string, value: string): void;
  remove(): void;
}
interface Rewriter {
  on(selector: string, handler: { element(element: RewriteElement): void }): Rewriter;
  transform(response: Response): Response;
}
declare const HTMLRewriter: new () => Rewriter;

export function rewriteDeviceHtml(response: Response, origin: string, id: ToyId): Response {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const meta = deviceMetadata(origin, id);
  const rewriter = new HTMLRewriter().on('title', { element: el => el.setInnerContent(meta.title) });
  const content = (selector: string, value: string): void => {
    rewriter.on(selector, { element: el => el.setAttribute('content', value) });
  };
  content('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', meta.description);
  content('meta[property="og:title"], meta[name="twitter:title"]', meta.title);
  content('meta[property="og:image"], meta[name="twitter:image"]', meta.image);
  content('meta[property="og:image:type"]', meta.imageType);
  content('meta[property="og:image:alt"], meta[name="twitter:image:alt"]', meta.imageAlt);
  content('meta[property="og:url"]', meta.url);
  rewriter.on('link[rel="canonical"]', { element: el => el.setAttribute('href', meta.url) });
  rewriter.on('meta[property="og:image:width"], meta[property="og:image:height"]', { element: el => el.remove() });
  return rewriter.transform(response);
}
