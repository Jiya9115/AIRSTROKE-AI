/** Every slide is turned into an image data URL, whatever the source format. */
import { api } from '../../services/api';

const SIZE = { w: 1600, h: 900 };

function textSlide(title: string, lines: string[], index: number): string {
  const c = document.createElement('canvas');
  c.width = SIZE.w;
  c.height = SIZE.h;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, SIZE.w, SIZE.h);
  g.addColorStop(0, '#111a33');
  g.addColorStop(1, index % 2 ? '#1c1640' : '#0c2342');
  x.fillStyle = g;
  x.fillRect(0, 0, SIZE.w, SIZE.h);
  x.fillStyle = '#fff';
  x.font = '600 76px Inter, system-ui, sans-serif';
  x.fillText(title, 120, 230);
  x.fillStyle = '#b8c4e0';
  x.font = '40px Inter, system-ui, sans-serif';
  lines.forEach((l, i) => x.fillText(l, 120, 370 + i * 82));
  return c.toDataURL('image/png');
}

export const sampleDeck = () =>
  [
    ['Present with your hands', ['Start the camera, then swipe an open palm left for the next slide.', 'Swipe right to go back.']],
    ['Annotate in the air', ['Index finger draws.', 'Pinch and drag to highlight.', 'Two fingers show a laser pointer.']],
    ['Stay in control', ['Hold four fingers to clear your notes.', 'A closed fist pauses everything.']],
  ].map(([title, lines], i) => textSlide(title as string, lines as string[], i));

async function pdfSlides(data: ArrayBuffer): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data });
  const pdf = await task.promise;
  const out: string[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 150); n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(SIZE.w / base.width, SIZE.h / base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    out.push(canvas.toDataURL('image/jpeg', 0.9));
  }
  await task.destroy();
  return out;
}

export async function loadDeck(files: File[]): Promise<string[]> {
  const [first] = files;
  const name = first.name.toLowerCase();
  if (name.endsWith('.pdf')) return pdfSlides(await first.arrayBuffer());
  if (/\.(pptx?|odp)$/.test(name)) {
    const form = new FormData();
    form.append('file', first);
    return pdfSlides(await api<ArrayBuffer>('/presentation/convert', { body: form }));
  }
  const pictures = files.filter((f) => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!pictures.length) throw new Error('Choose a PDF, PowerPoint file, or images.');
  return Promise.all(
    pictures.map(
      (f) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error(`Could not read ${f.name}`));
          reader.readAsDataURL(f);
        }),
    ),
  );
}
